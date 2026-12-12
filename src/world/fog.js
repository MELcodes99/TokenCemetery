// Ground-hugging height fog. Replaces Three.js's fog shader chunks so every
// material gets: normal distance fog + a dense layer that sits on the ground
// and thins out with height (like real night mist in a graveyard).
// Must run BEFORE any material is compiled.
import * as THREE from 'three';

export function installHeightFog({ base = 0.0, falloff = 1.15, density = 0.085 } = {}) {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = `
#ifdef USE_FOG
  varying float fogDepth;
  varying float fogWorldY;
#endif`;
  C.fog_vertex = `
#ifdef USE_FOG
  fogDepth = - mvPosition.z;
  fogWorldY = dot( viewMatrix[ 1 ].xyz, mvPosition.xyz - viewMatrix[ 3 ].xyz ); // world-space height (works on WebGL1 too)
#endif`;
  C.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float fogDepth;
  varying float fogWorldY;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
  C.fog_fragment = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogDepth * fogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, fogDepth );
  #endif
  float hgtK = exp( - max( fogWorldY - ${base.toFixed(3)}, 0.0 ) * ${falloff.toFixed(3)} );
  float groundFog = 1.0 - exp( - fogDepth * ${density.toFixed(4)} * hgtK );
  fogFactor = clamp( max( fogFactor, groundFog * 0.92 ), 0.0, 1.0 );
  vec3 fogTint = mix( fogColor, fogColor * 1.35 + vec3( 0.015, 0.018, 0.03 ), hgtK );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );
#endif`;
}
