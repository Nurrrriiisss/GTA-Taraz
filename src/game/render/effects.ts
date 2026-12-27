import * as T from 'three';

// The beams that mark a job. Smoke, fire and sparks live in ../vfx.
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
