import {
  DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, type IUniform,
} from 'three'
import { CROSS_GLSL } from './crossing'
import type { ParticleFrame } from './splash'

/**
 * The entry's bubbles (see ./splash) in one instanced draw of camera-facing quads (kinds 0–2, by size): a microbubble
 * is a soft speck a little brighter than the water; a readable one is a flattened, wobbling, transparent body that
 * refracts the water around it, with a soft rim and one small highlight. They fade into the water with distance like
 * everything under it, show only on the water side of the lens crossing, are tone-mapped like the rest of the scene
 * and depth-tested against it, so the sub and the water hide them.
 */
export function createSplashParticles(env: Record<string, IUniform>, max: number) {
  const quad = new PlaneGeometry(2, 2)
  const geometry = new InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.getAttribute('position'))
  const data = new InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage)
  const look = new InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage)
  geometry.setAttribute('iData', data)
  geometry.setAttribute('iLook', look)
  geometry.instanceCount = 0
  const material = new ShaderMaterial({
    uniforms: {
      uSigma: env.uSigma, uPixelAngle: env.uPixelAngle, uShallow: env.uShallow, uDeep: env.uDeep, uDepthScale: env.uDepthScale,
      uHaze: env.uHaze, uSkyLight: env.uSkyLight, uTime: env.uTime, uCrossY: env.uCrossY, uScreen: env.uScreen,
    },
    vertexShader: /* glsl */ `
      uniform float uPixelAngle;
      uniform float uTime;
      attribute vec4 iData; // x, y, z, radius (m)
      attribute vec4 iLook; // alpha, kind (0–2 bubble size class), seed, unused
      varying vec2 vUv;
      varying float vAlpha;
      varying float vPx;
      varying float vDepth;
      varying float vDist;
      varying float vKind;
      varying float vSeed;
      void main() {
        vec3 c = iData.xyz;
        float dist = distance(c, cameraPosition);
        float px = dist * uPixelAngle; // one drawn pixel there (m)
        // never drawn smaller than a pixel across: a tinier one is drawn that size and as much fainter as it is smaller
        float r = max(iData.w, 0.9 * px);
        vAlpha = iLook.x * iData.w / r;
        vPx = r / px;
        vDepth = -c.y;
        vDist = dist;
        vKind = iLook.y;
        vSeed = iLook.z;
        vUv = position.xy;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec2 axis = vec2(1.0, 0.0);
        vec2 s = vec2(1.0);
        if (iLook.y > 0.5) {
          // a readable bubble: a flattened, wobbling ellipsoid (the big ones flatter and wobbling more), rocking a little
          bool big = iLook.y > 1.5;
          float q = (big ? 0.1 : 0.06) * sin(uTime * (7.0 + 5.0 * iLook.z) + 6.2832 * iLook.z);
          s = big ? vec2(1.12 + q, 0.74 - q) : vec2(1.06 + q, 0.84 - q);
          float a = 0.35 * sin(uTime * (2.0 + 1.5 * iLook.z) + 3.0 * iLook.z);
          axis = vec2(cos(a), sin(a));
        }
        vec2 o = position.xy * s;
        vec2 w = axis * o.x + vec2(-axis.y, axis.x) * o.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(c + (right * w.x + up * w.y) * r, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uSigma;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform float uDepthScale;
      uniform vec3 uHaze;
      uniform float uSkyLight;
      uniform float uTime;
      uniform float uCrossY;
      uniform vec2 uScreen;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vPx;
      varying float vDepth;
      varying float vDist;
      varying float vKind;
      varying float vSeed;
      ${CROSS_GLSL}
      void main() {
        float d = length(vUv);
        if (d > 1.0) discard;
        float wet = crossWet(gl_FragCoord.xy);
        float a;
        vec3 col;
        {
          // the water's light looking up from the bubble's depth (as the water's own colour): what it mirrors
          vec3 lit = mix(uDeep, uShallow, exp(-max(vDepth, 0.0) / uDepthScale)) * 1.25;
          if (vPx < 2.5) {
            // a microbubble (texture): a soft speck, a little brighter than the water it is in
            a = 0.6 * exp(-2.2 * d * d);
            col = lit * 2.2;
          } else {
            // a transparent body that refracts the water around it: lighter toward its top (it bends the brighter
            // water above into view), a soft, slightly lighter rim and one small highlight; never a white ring or dot
            float body = 0.2 * (1.0 - smoothstep(0.78, 1.0, d));
            float rim = 0.13 * smoothstep(0.55, 0.92, d) * (1.0 - smoothstep(0.92, 1.0, d));
            vec2 h = vUv - vec2(-0.3 + 0.12 * vSeed, 0.4 - 0.1 * fract(vSeed * 7.3));
            float spot = 0.45 * exp(-dot(h, h) / 0.018);
            a = body + rim + spot;
            col = (lit * (0.9 + 0.55 * (0.5 + 0.5 * vUv.y)) * body + lit * 1.7 * rim + lit * 2.6 * spot) / max(a, 1e-4);
          }
          a *= wet * exp(-uSigma * 0.35 * vDist);
        }
        a = clamp(a * vAlpha, 0.0, 1.0);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a);
      }`,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    depthTest: true,
  })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 1.8
  mesh.visible = false
  return {
    mesh,
    /** Shows this frame's particles. */
    update(frame: ParticleFrame) {
      const n = Math.min(frame.count, max)
      ;(data.array as Float32Array).set(frame.data.subarray(0, n * 4))
      ;(look.array as Float32Array).set(frame.look.subarray(0, n * 4))
      for (const [a, k] of [[data, 4], [look, 4]] as const) {
        a.clearUpdateRanges()
        a.addUpdateRange(0, n * k)
        a.needsUpdate = true
      }
      geometry.instanceCount = n
      mesh.visible = n > 0
    },
    hide() {
      mesh.visible = false
    },
    /** Readies it to be drawn once while the poster still covers the canvas (see the scene's load): nothing shows. */
    warm(x: number, y: number, z: number) {
      ;(data.array as Float32Array).set([x, y, z, 0.002, x, y + 0.5, z, 0.008], 0)
      ;(look.array as Float32Array).set([0, 0, 0, 0, 0, 1, 0, 0], 0)
      data.needsUpdate = true
      look.needsUpdate = true
      geometry.instanceCount = 2
      mesh.visible = true
    },
    dispose() {
      quad.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
