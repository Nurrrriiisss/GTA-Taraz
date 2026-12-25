import * as T from 'three';

// Smoke, sparks and glitter in one draw call, and the beams that mark a job.
const VERTEX = `attribute vec4 place;attribute vec4 tint;attribute vec2 kind;
varying vec2 v;varying vec4 vTint;varying float vHot;varying float vSeed;varying float vHigh;
void main(){
  v=uv*2.-1.;vTint=tint;vHot=kind.x;vSeed=kind.y;
  vec4 p=viewMatrix*vec4(place.xyz,1.);
  float a=kind.y*6.283+(1.-tint.a)*1.6*(kind.y-.5),c=cos(a),s=sin(a);
  vec2 off=mat2(c,s,-s,c)*position.xy*place.w;
  p.xy+=off;
  vHigh=place.y+dot(off,viewMatrix[1].xy);
  gl_Position=projectionMatrix*p;
}`;
const FRAGMENT = `varying vec2 v;varying vec4 vTint;varying float vHot;varying float vSeed;varying float vHigh;uniform vec3 light;
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  float r=length(v);
  if(vHot>.5){
    // Sparks and flames: a hot core that burns past white and blooms.
    float core=pow(max(0.,1.-r),2.4);
    vec3 fire=vTint.rgb*mix(vec3(1.),vTint.rgb,.75);
    gl_FragColor=vec4((fire*core*4.+vec3(1.,.72,.42)*pow(core,5.)*7.)*vTint.a,core*vTint.a);
  }else{
    float n=noise(v*2.1+vSeed*37.)*.62+noise(v*5.3+vSeed*91.)*.38;
    float body=smoothstep(1.,.25,r+(n-.5)*.95);
    vec3 round_=normalize(vec3(v+(n-.5)*.7,.75));
    gl_FragColor=vec4(vTint.rgb*light*(.58+.5*round_.y+.16*n),body*vTint.a*.62*smoothstep(-.02,.55,vHigh));
  }
  if(gl_FragColor.a<.004)discard;
  #include <colorspace_fragment>
}`;
/** Colours that burn. Greys, browns and sand are lit smoke and dust. */
export function glows(hex: number) {
  const r = hex >> 16,
    g = (hex >> 8) & 255,
    b = hex & 255;
  const max = Math.max(r, g, b);
  return max > 150 && (max - Math.min(r, g, b)) / max > 0.42;
}
export class Puffs {
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  private place: T.InstancedBufferAttribute;
  private tint: T.InstancedBufferAttribute;
  private kind: T.InstancedBufferAttribute;
  private n = 0;
  constructor(limit: number) {
    const g = new T.InstancedBufferGeometry(),
      plane = new T.PlaneGeometry(2, 2);
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    g.setAttribute('uv', plane.attributes.uv);
    const live = (size: number) =>
      new T.InstancedBufferAttribute(new Float32Array(limit * size), size).setUsage(T.DynamicDrawUsage);
    g.setAttribute('place', (this.place = live(4) as T.InstancedBufferAttribute));
    g.setAttribute('tint', (this.tint = live(4) as T.InstancedBufferAttribute));
    g.setAttribute('kind', (this.kind = live(2) as T.InstancedBufferAttribute));
    this.mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        uniforms: { light: { value: new T.Color(1, 1, 1) } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 130;
  }
  begin() {
    this.n = 0;
  }
  add(x: number, y: number, z: number, size: number, c: T.Color, alpha: number, hot: boolean, seed: number) {
    const i = this.n++;
    this.place.setXYZW(i, x, y, z, size);
    this.tint.setXYZW(i, c.r, c.g, c.b, alpha);
    this.kind.setXY(i, hot ? 1 : 0, seed);
  }
  end(light: T.Color) {
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.material.uniforms.light.value.copy(light);
    if (this.n) this.place.needsUpdate = this.tint.needsUpdate = this.kind.needsUpdate = true;
  }
}

/** A pillar of light with a turning ornament on the ground. */
export function beacon(hex: number, height: number, time: { value: number }) {
  const g = new T.Group(),
    color = new T.Color(hex);
  const glow = (fragmentShader: string) =>
    new T.ShaderMaterial({
      uniforms: { color: { value: color }, time },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      vertexShader:
        'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform vec3 color;uniform float time;void main(){${fragmentShader}}`,
    });
  const beam = new T.Mesh(
    new T.CylinderGeometry(1.35, 1.75, height, 28, 1, true).translate(0, height / 2, 0),
    glow(`float rise=pow(1.-v.y,2.2);
      float band=.75+.25*sin(v.y*34.-time*3.4);
      float streak=.7+.3*sin(v.x*75.4+time*.7);
      gl_FragColor=vec4(color*(rise*band*streak*.62+smoothstep(.06,0.,v.y)*1.6),1.);`)
  );
  const floor = new T.Mesh(
    new T.PlaneGeometry(8.4, 8.4).rotateX(-Math.PI / 2).translate(0, 0.07, 0),
    glow(`vec2 p=(v-.5)*8.4;float r=length(p),a=atan(p.y,p.x)+time*.35;
      float ring=smoothstep(.09,0.,abs(r-3.15))+.6*smoothstep(.05,0.,abs(r-2.72));
      // Eight ram horns, the ornament of felt carpets.
      float k=mod(a,.7854)-.3927;vec2 q=vec2(abs(k)*2.2,r-2.18);
      ring+=smoothstep(.07,.02,abs(length(q-vec2(.26,0.))-.2))*step(-.12,q.y);
      float pulse=smoothstep(.35,0.,abs(r-fract(time*.45)*3.1))*(1.-fract(time*.45))*.4;
      gl_FragColor=vec4(color*(ring*1.7+pulse+.1*smoothstep(3.1,0.,r)),1.);`)
  );
  const gem = new T.Mesh(
    new T.OctahedronGeometry(0.62, 0).scale(1, 1.35, 1),
    new T.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.5, roughness: 0.15 })
  );
  gem.position.y = 3.2;
  beam.renderOrder = floor.renderOrder = 110;
  g.add(floor, beam, gem);
  return g;
}
