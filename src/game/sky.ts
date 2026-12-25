import * as T from 'three';

// A painted strip wrapped over a camera-centred dome, plus two screen-space
// ghosts. Drawing the flare on the sky means solid buildings occlude it.
export class AmberSky extends T.Group {
  day = { value: 1 };
  dusk = { value: 0 };
  /** Overcast: 1 hides the sun, the stars and the hills. */
  cover = { value: 0 };
  private sun = { value: new T.Vector3() };
  private horizon = { value: new T.Color() };
  private strip = new T.DataTexture(new Uint8Array(1024 * 512 * 4), 1024, 512);
  constructor() {
    super();
    const data = this.strip.image.data!;
    for (let i = 0; i < 1024 * 512; i++) {
      const x = ((i % 1024) * Math.PI) / 512,
        y = Math.floor(i / 1024) / 512;
      const clouds = Math.max(
        0,
        Math.sin(6 * x + y * 48) + 0.68 * Math.cos(10 * x - y * 84) + 0.52 * Math.sin(15 * x + y * 67) - 0.9
      );
      data[4 * i] = Math.min(255, clouds * 158);
      data[4 * i + 1] = Math.min(255, y * 255);
      data[4 * i + 2] = Math.sin(i * 474.3) > 0.99996 ? 255 : 0;
      data[4 * i + 3] = 255;
    }
    this.strip.wrapS = T.RepeatWrapping;
    this.strip.magFilter = T.LinearFilter;
    this.strip.needsUpdate = true;
    const sky = new T.Mesh(
      new T.SphereGeometry(2100, 36, 18),
      new T.ShaderMaterial({
        uniforms: {
          strip: { value: this.strip },
          sun: this.sun,
          day: this.day,
          dusk: this.dusk,
          cover: this.cover,
          haze: this.horizon,
        },
        side: T.BackSide,
        depthWrite: false,
        vertexShader: `varying vec3 ray;varying vec2 v;
       void main(){v=uv;ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform sampler2D strip;uniform float day,dusk,cover;uniform vec3 sun,haze;
      varying vec3 ray;varying vec2 v;
      void main(){
        vec3 p=normalize(ray),s=normalize(sun);
        vec3 ink=texture2D(strip,v).rgb;
        vec3 top=mix(vec3(.012,.016,.056),vec3(.038,.235,.473),day);
        top=mix(top,vec3(.26,.077,.17),dusk);
        vec3 sky=mix(haze,top,smoothstep(-.05,.36,p.y));
        sky+=ink.r*mix(vec3(.03),vec3(.49,.31,.19),day)*smoothstep(.01,.16,p.y);
        // Small stationary stars, then two bands of distant foothills.
        vec2 cell=vec2(v.x*2300.,v.y*1150.);
        float star=fract(sin(dot(floor(cell),vec2(47.2,81.31)))*7649.49);
        sky+=step(.998,star)*(1.-day)*(1.-smoothstep(.02,.47,length(fract(cell)-.5)))*.95;
        float x=v.x*6.2831853;
        float crest=.061+.028*sin(x*7.)+.016*cos(x*15.)+.01*sin(x*34.)+.006*cos(x*90.)+.003*sin(x*154.);
        float ridge=.033+.021*cos(x*8.)+.008*sin(x*21.)+.005*cos(x*47.);
        vec3 foothills=mix(vec3(.017,.029,.059),vec3(.24,.245,.255),day);
        sky=mix(sky,foothills,(1.-smoothstep(crest-.002,crest+.002,p.y))*.25);
        sky=mix(sky,foothills*.71,(1.-smoothstep(ridge-.002,ridge+.002,p.y))*.28);
        sky=mix(haze,sky,smoothstep(-.016,.034,p.y));
        float a=max(0.,dot(p,s));
        float sunlit=smoothstep(-.04,.12,s.y);
        sky+=vec3(1.,.51,.16)*(pow(a,14.)*.29+pow(a,330.)*.6+smoothstep(.99954,.99962,a)*3.)*sunlit;
        vec3 f=normalize(-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]));
        float ghost=length(p-normalize(f*1.5-s*.5));
        sky+=vec3(.28,.09,.04)*(1.-smoothstep(.035,.045,ghost))*smoothstep(.85,1.,dot(f,s))*sunlit;
        sky=mix(sky,haze*(1.+.12*p.y),cover*.92);
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`,
      })
    );
    // Draw the sky behind opaque geometry, so early depth rejection skips covered pixels.
    sky.renderOrder = 100;
    this.add(sky);
  }
  update(camera: T.Camera, sun: T.Vector3, haze: T.Color) {
    this.position.copy(camera.position);
    this.sun.value.copy(sun);
    this.horizon.value.copy(haze);
  }
  dispose() {
    this.strip.dispose();
  }
}
