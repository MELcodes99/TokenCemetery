// Post-processing: HDR render -> bloom -> film grade (ACES, teal/orange, vignette, grain).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, exposure: { value: 1.0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; uniform float exposure; varying vec2 vUv;
    vec3 RRTAndODTFit(vec3 v){vec3 a=v*(v+0.0245786)-0.000090537;vec3 b=v*(0.983729*v+0.4329510)+0.238081;return a/b;}
    vec3 aces(vec3 c){
      const mat3 IN=mat3(vec3(0.59719,0.07600,0.02840),vec3(0.35458,0.90834,0.13383),vec3(0.04823,0.01566,0.83777));
      const mat3 OUT=mat3(vec3(1.60475,-0.10208,-0.00327),vec3(-0.53108,1.10813,-0.07276),vec3(-0.07367,-0.00605,1.07602));
      c*=exposure/0.6; c=IN*c; c=RRTAndODTFit(c); c=OUT*c; return clamp(c,0.0,1.0);
    }
    vec3 toSRGB(vec3 c){return mix(pow(c,vec3(0.41666))*1.055-0.055, c*12.92, vec3(lessThanEqual(c,vec3(0.0031308))));}
    float rand(vec2 co){return fract(sin(dot(co,vec2(12.9898,78.233)))*43758.5453);}
    void main(){
      vec3 c=toSRGB(aces(texture2D(tDiffuse,vUv).rgb));
      float L=dot(c,vec3(0.299,0.587,0.114));
      float sh=clamp(1.0-L*2.2,0.0,1.0), hi=clamp((L-0.35)*1.8,0.0,1.0);
      c+=sh*vec3(-0.03,0.025,0.07)+hi*vec3(0.06,0.0,-0.06);
      c=clamp(c,0.0,1.0); c=c-0.18*(c-c*c)*(2.0*c-1.0); c=clamp(c*1.03,0.0,1.0);
      vec2 d=(vUv-0.5)*2.0; c*=clamp(1.12-0.42*dot(d,d),0.3,1.0);
      c+=(rand(gl_FragCoord.xy)-0.5)/255.0; // static dither: no banding, no crawling grain
      gl_FragColor=vec4(c,1.0);
    }`,
};

export function makeComposer(renderer, scene, camera, quality) {
  const size = renderer.getSize(new THREE.Vector2());
  const pr = renderer.getPixelRatio();
  const opts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  // multisampled target keeps edges smooth (plain render targets lose the canvas's antialiasing)
  let rt;
  if (renderer.capabilities.isWebGL2) { rt = new THREE.WebGLMultisampleRenderTarget(size.x * pr, size.y * pr, opts); rt.samples = quality === 'low' ? 4 : 4; }
  else rt = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, opts);
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), quality === 'low' ? 0.42 : 0.5, 0.5, 0.9); // threshold high: only real lights bloom, no sparkle
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  return {
    composer,
    setSize(w, h) { composer.setSize(w, h); bloom.setSize(w, h); },
    render(t) { grade.uniforms.time.value = t; composer.render(); },
  };
}
