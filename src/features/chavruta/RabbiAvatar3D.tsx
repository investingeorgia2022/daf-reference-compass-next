import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { RabbiState } from './chavrutaTypes';
import {
  RABBI_EXPRESSION_META,
  rabbiStateToExpression,
  type RabbiExpression,
} from './rabbiExpressionMachine';
import type { AvatarFrame, AvatarSyncHandle } from './avatarTypes';

export interface RabbiAvatar3DProps {
  state: RabbiState;
  isLive: boolean;
  compact?: boolean;
  fillHeight?: boolean;
  expanded?: boolean;
  frameRef?: React.MutableRefObject<AvatarFrame> | undefined;
  avatarDriver?: AvatarSyncHandle | undefined;
  onUnavailable?: ((reason: string) => void) | undefined;
  onStageClick?: (() => void) | undefined;
  expandOverlay?: React.ReactNode | undefined;
}

const HALO_COLOR_HEX: Record<RabbiExpression, number> = {
  listening: 0xd4a44a,
  thinking: 0x7dd3fc,
  speaking: 0xf5c65c,
  challenging: 0xfb923c,
  aha: 0x6ee7b7,
};

// Pre-allocated math helpers — zero GC inside render loop.
const _targetHaloColor = new THREE.Color();
const _currentHaloColor = new THREE.Color(HALO_COLOR_HEX.listening);

function detectSoftwareWebGL(): { supported: boolean; isSoftwareGl: boolean } {
  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true };
  }
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      (probeCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ??
      (probeCanvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { supported: false, isSoftwareGl: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

function disposeObject3DTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) {
          m.dispose();
        }
      } else {
        mesh.material.dispose();
      }
    }
  });
}

function buildScholarlyBust(): {
  bustGroup: THREE.Group;
  headGroup: THREE.Group;
  jawGroup: THREE.Group;
  browLeft: THREE.Mesh;
  browRight: THREE.Mesh;
  eyeLeftIris: THREE.Mesh;
  eyeRightIris: THREE.Mesh;
  haloMat: THREE.MeshStandardMaterial;
} {
  const bustGroup = new THREE.Group();

  // Materials with distinct PBR roughness/metalness contrast
  const coatMat = new THREE.MeshStandardMaterial({
    color: 0x161a26,
    roughness: 0.86,
    metalness: 0.04,
  });
  const tallitMat = new THREE.MeshStandardMaterial({
    color: 0xe6decb,
    roughness: 0.88,
    metalness: 0.02,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x1d2334,
    roughness: 0.84,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xdcb492,
    roughness: 0.58,
    metalness: 0.0,
  });
  const beardMat = new THREE.MeshStandardMaterial({
    color: 0xc9c2b5,
    roughness: 0.92,
    metalness: 0.0,
  });
  const velvetMat = new THREE.MeshStandardMaterial({
    color: 0x101420,
    roughness: 0.85,
    metalness: 0.08,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd8b15f,
    roughness: 0.22,
    metalness: 0.88,
  });
  const scleraMat = new THREE.MeshStandardMaterial({
    color: 0xf4efe6,
    roughness: 0.26,
    metalness: 0.0,
  });
  const irisMat = new THREE.MeshStandardMaterial({
    color: 0x2e2318,
    roughness: 0.18,
    metalness: 0.12,
  });
  const mouthCavityMat = new THREE.MeshStandardMaterial({
    color: 0x452420,
    roughness: 0.78,
    metalness: 0.0,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0xb57b6a,
    roughness: 0.5,
    metalness: 0.0,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x3b2819,
    roughness: 0.62,
    metalness: 0.05,
  });
  const parchmentMat = new THREE.MeshStandardMaterial({
    color: 0xe6d6b5,
    roughness: 0.88,
    metalness: 0.0,
  });
  const haloMat = new THREE.MeshStandardMaterial({
    color: HALO_COLOR_HEX.listening,
    emissive: HALO_COLOR_HEX.listening,
    emissiveIntensity: 0.65,
    roughness: 0.3,
    metalness: 0.75,
  });

  // 1. Torso / dark wool coat (LatheGeometry silhouette)
  const torsoPts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.95, 0),
    new THREE.Vector2(0.92, 0.52),
    new THREE.Vector2(0.76, 0.92),
    new THREE.Vector2(0.46, 1.08),
    new THREE.Vector2(0.24, 1.15),
    new THREE.Vector2(0.01, 1.15),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 28);
  torsoGeo.scale(1.08, 1.0, 0.62);
  const torso = new THREE.Mesh(torsoGeo, coatMat);
  torso.position.y = -1.25;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bustGroup.add(torso);

  // 2. Tallit collar rim with dark stripe accent
  const tallitGeo = new THREE.TorusGeometry(0.44, 0.085, 12, 32, Math.PI * 1.18);
  const tallit = new THREE.Mesh(tallitGeo, tallitMat);
  tallit.position.set(0, -0.22, 0.14);
  tallit.rotation.set(Math.PI * 0.42, 0, Math.PI * -0.09);
  tallit.scale.set(1.22, 1.0, 0.85);
  bustGroup.add(tallit);

  const stripeGeo = new THREE.TorusGeometry(0.44, 0.022, 8, 32, Math.PI * 1.18);
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.set(0, -0.19, 0.21);
  stripe.rotation.set(Math.PI * 0.42, 0, Math.PI * -0.09);
  stripe.scale.set(1.22, 1.0, 0.85);
  bustGroup.add(stripe);

  // Head pivot group (driven smoothly by gaze/headTilt + breath)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.28, 0.02);
  bustGroup.add(headGroup);

  // 3. Neck & head base (LatheGeometry contour)
  const headPts = [
    new THREE.Vector2(0.01, -0.45),
    new THREE.Vector2(0.22, -0.45),
    new THREE.Vector2(0.21, -0.22),
    new THREE.Vector2(0.36, -0.14),
    new THREE.Vector2(0.46, 0.05),
    new THREE.Vector2(0.49, 0.28),
    new THREE.Vector2(0.46, 0.52),
    new THREE.Vector2(0.35, 0.68),
    new THREE.Vector2(0.01, 0.74),
  ];
  const headGeo = new THREE.LatheGeometry(headPts, 32);
  headGeo.scale(0.95, 1.0, 0.96);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = -0.12;
  head.castShadow = true;
  headGroup.add(head);

  // Subtle nose bridge for profile depth
  const noseGeo = new THREE.ConeGeometry(0.075, 0.22, 12);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, 0.14, 0.48);
  nose.rotation.x = Math.PI * 0.08;
  nose.scale.set(0.85, 1.0, 0.9);
  headGroup.add(nose);

  // 4. Midnight velvet kippah with brushed gold trim ring
  const kippahGeo = new THREE.SphereGeometry(0.435, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.42);
  const kippah = new THREE.Mesh(kippahGeo, velvetMat);
  kippah.position.set(0, 0.24, -0.02);
  kippah.scale.set(0.97, 0.95, 0.98);
  headGroup.add(kippah);

  const kippahTrimGeo = new THREE.TorusGeometry(0.415, 0.014, 8, 36);
  const kippahTrim = new THREE.Mesh(kippahTrimGeo, brassMat);
  kippahTrim.position.set(0, 0.345, -0.02);
  kippahTrim.rotation.x = Math.PI * 0.5;
  kippahTrim.scale.set(0.96, 0.98, 1.0);
  headGroup.add(kippahTrim);

  // 5. Rounded scholarly beard (beveled ExtrudeGeometry profile)
  const beardShape = new THREE.Shape();
  beardShape.moveTo(-0.38, 0.06);
  beardShape.quadraticCurveTo(-0.42, -0.32, -0.22, -0.58);
  beardShape.quadraticCurveTo(0, -0.72, 0.22, -0.58);
  beardShape.quadraticCurveTo(0.42, -0.32, 0.38, 0.06);
  beardShape.quadraticCurveTo(0.24, -0.06, 0, -0.08);
  beardShape.quadraticCurveTo(-0.24, -0.06, -0.38, 0.06);

  const beardGeo = new THREE.ExtrudeGeometry(beardShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.05,
    bevelSegments: 4,
    curveSegments: 16,
  });
  beardGeo.center();
  const beard = new THREE.Mesh(beardGeo, beardMat);
  beard.position.set(0, -0.22, 0.26);
  beard.castShadow = true;
  headGroup.add(beard);

  // 6. Upper mustache arch
  const stacheGeo = new THREE.TorusGeometry(0.16, 0.042, 8, 18, Math.PI);
  const stache = new THREE.Mesh(stacheGeo, beardMat);
  stache.position.set(0, -0.04, 0.44);
  stache.rotation.z = Math.PI;
  stache.scale.set(1.25, 0.55, 0.8);
  headGroup.add(stache);

  // 7. Articulated jaw/mouth cavity & lower lip (driven by smoothed RMS envelope)
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.04, 0.415);
  headGroup.add(jawGroup);

  const mouthCavityGeo = new THREE.SphereGeometry(0.088, 14, 10);
  mouthCavityGeo.scale(1.3, 0.45, 0.42);
  const mouthCavity = new THREE.Mesh(mouthCavityGeo, mouthCavityMat);
  jawGroup.add(mouthCavity);

  const lowerLipGeo = new THREE.TorusGeometry(0.085, 0.018, 8, 16, Math.PI);
  const lowerLip = new THREE.Mesh(lowerLipGeo, lipMat);
  lowerLip.position.set(0, -0.018, 0.025);
  lowerLip.rotation.z = Math.PI;
  lowerLip.scale.set(1.18, 0.65, 0.7);
  jawGroup.add(lowerLip);

  // 8. Eyes (sclera + mobile iris pupils driven by gazeX/gazeY)
  const eyeGeo = new THREE.SphereGeometry(0.068, 16, 12);
  const irisGeo = new THREE.SphereGeometry(0.036, 12, 10);

  const eyeLeft = new THREE.Mesh(eyeGeo, scleraMat);
  eyeLeft.position.set(-0.16, 0.22, 0.41);
  headGroup.add(eyeLeft);

  const eyeRight = new THREE.Mesh(eyeGeo, scleraMat);
  eyeRight.position.set(0.16, 0.22, 0.41);
  headGroup.add(eyeRight);

  const eyeLeftIris = new THREE.Mesh(irisGeo, irisMat);
  eyeLeftIris.position.set(-0.16, 0.22, 0.468);
  headGroup.add(eyeLeftIris);

  const eyeRightIris = new THREE.Mesh(irisGeo, irisMat);
  eyeRightIris.position.set(0.16, 0.22, 0.468);
  headGroup.add(eyeRightIris);

  // 9. Expressive eyebrows (driven by browLift & browTilt)
  const browGeo = new THREE.CapsuleGeometry(0.022, 0.13, 6, 10);
  const browLeft = new THREE.Mesh(browGeo, beardMat);
  browLeft.position.set(-0.165, 0.345, 0.44);
  browLeft.rotation.z = Math.PI * 0.5;
  headGroup.add(browLeft);

  const browRight = new THREE.Mesh(browGeo, beardMat);
  browRight.position.set(0.165, 0.345, 0.44);
  browRight.rotation.z = Math.PI * 0.5;
  headGroup.add(browRight);

  // 10. Scholarly wire-rimmed spectacles (brushed brass)
  const rimGeo = new THREE.TorusGeometry(0.11, 0.011, 8, 24);
  const leftRim = new THREE.Mesh(rimGeo, brassMat);
  leftRim.position.set(-0.16, 0.22, 0.485);
  headGroup.add(leftRim);

  const rightRim = new THREE.Mesh(rimGeo, brassMat);
  rightRim.position.set(0.16, 0.22, 0.485);
  headGroup.add(rightRim);

  const bridgeGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.11, 8);
  const bridge = new THREE.Mesh(bridgeGeo, brassMat);
  bridge.position.set(0, 0.23, 0.49);
  bridge.rotation.z = Math.PI * 0.5;
  headGroup.add(bridge);

  // 11. Subtle open Gemara lectern base + state-reactive halo ring
  const lecternBaseGeo = new THREE.BoxGeometry(1.38, 0.08, 0.52);
  const lecternBase = new THREE.Mesh(lecternBaseGeo, woodMat);
  lecternBase.position.set(0, -1.04, 0.58);
  lecternBase.rotation.x = 0.28;
  lecternBase.receiveShadow = true;
  bustGroup.add(lecternBase);

  const pageGeo = new THREE.BoxGeometry(0.56, 0.03, 0.42);
  const leftPage = new THREE.Mesh(pageGeo, parchmentMat);
  leftPage.position.set(-0.295, -0.98, 0.59);
  leftPage.rotation.set(0.28, 0, 0.08);
  bustGroup.add(leftPage);

  const rightPage = new THREE.Mesh(pageGeo, parchmentMat);
  rightPage.position.set(0.295, -0.98, 0.59);
  rightPage.rotation.set(0.28, 0, -0.08);
  bustGroup.add(rightPage);

  const haloGeo = new THREE.TorusGeometry(1.12, 0.016, 10, 64);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.set(0, 0.24, -0.58);
  bustGroup.add(halo);

  return {
    bustGroup,
    headGroup,
    jawGroup,
    browLeft,
    browRight,
    eyeLeftIris,
    eyeRightIris,
    haloMat,
  };
}

export const RabbiAvatar3D: React.FC<RabbiAvatar3DProps> = React.memo(({
  state,
  isLive,
  compact = false,
  fillHeight = false,
  expanded = false,
  frameRef,
  avatarDriver,
  onUnavailable,
  onStageClick,
  expandOverlay,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onUnavailableRef = useRef(onUnavailable);
  const sharedFrameRef = useRef(frameRef ?? avatarDriver?.frameRef);
  const driverRef = useRef(avatarDriver);
  const isLiveRef = useRef(isLive);

  onUnavailableRef.current = onUnavailable;
  sharedFrameRef.current = frameRef ?? avatarDriver?.frameRef;
  driverRef.current = avatarDriver;
  isLiveRef.current = isLive;

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const probe = detectSoftwareWebGL();
    if (!probe.supported) {
      onUnavailableRef.current?.('WebGL is unavailable on this device.');
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !probe.isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      onUnavailableRef.current?.('WebGL renderer failed to initialize.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      probe.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.shadowMap.enabled = !probe.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0f17);
    scene.fog = new THREE.FogExp2(0x0c0f17, 0.14);

    // Studio PBR environment reflection
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const width = Math.max(120, host.clientWidth || 320);
    const height = Math.max(120, host.clientHeight || 320);
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 20);
    camera.position.set(0, 0.16, 4.15);
    camera.lookAt(0, -0.04, 0);
    renderer.setSize(width, height, false);

    // Warm/cool 3-point candlelit Beit Midrash lighting rig
    const hemi = new THREE.HemisphereLight(0x8fa8d6, 0x3b2a17, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffdfb0, 2.05);
    keyLight.position.set(2.4, 3.1, 3.2);
    keyLight.castShadow = !probe.isSoftwareGl;
    keyLight.shadow.mapSize.width = 512;
    keyLight.shadow.mapSize.height = 512;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 2.2;
    keyLight.shadow.camera.bottom = -2.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf6c96f, 0.95);
    rimLight.position.set(-2.5, 1.8, -2.2);
    scene.add(rimLight);

    const bust = buildScholarlyBust();
    scene.add(bust.bustGroup);

    if (!probe.isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;
    let frameId: number | null = null;
    let timeoutId: number | null = null;

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      if (!disposed) {
        onUnavailableRef.current?.('WebGL graphics context was lost.');
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (disposed) return;
            const w = Math.max(120, host.clientWidth || 320);
            const h = Math.max(120, host.clientHeight || 320);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h, false);
          })
        : null;
    resizeObserver?.observe(host);

    const applySnapshotToScene = () => {
      const snap =
        sharedFrameRef.current?.current ?? driverRef.current?.getSnapshot();
      if (!snap) return;

      // Continuous gentle breathing + posture lift on the bust root
      bust.bustGroup.position.y = snap.breath * 0.018;

      // Low-amplitude head tilt/turn & subtle gaze drift
      bust.headGroup.rotation.z = snap.headTilt * 0.085;
      bust.headGroup.rotation.y = snap.gazeX * 0.14;
      bust.headGroup.rotation.x = -snap.gazeY * 0.07 + snap.breath * 0.015;

      // Fast-attack, soft-release mouth opening & lip shape driven by AnalyserNode visemes
      // (strictly zero during user speech / barge-in).
      const visemes = 'visemes' in snap ? snap.visemes : undefined;
      const mouthOpen = Math.max(0.0, Math.min(1.0, visemes && !visemes.closed ? visemes.jaw : snap.mouthEnergy));
      const lipRound = visemes ? Math.max(0, Math.min(1, visemes.roundO)) : 0;
      const lipSpread = visemes ? Math.max(0, Math.min(1, visemes.spreadE)) : 0;
      bust.jawGroup.scale.y = 0.25 + mouthOpen * 1.45;
      bust.jawGroup.scale.x = 1.0 + lipSpread * 0.28 - lipRound * 0.26;
      bust.jawGroup.position.y = -0.04 - mouthOpen * 0.045;

      // Subtle expressive eyebrows
      const browY = 0.345 + snap.browLift * 0.042;
      bust.browLeft.position.y = browY;
      bust.browRight.position.y = browY;
      bust.browLeft.rotation.z = Math.PI * 0.5 + snap.browTilt * 0.24;
      bust.browRight.rotation.z = Math.PI * 0.5 - snap.browTilt * 0.24;

      // Subtle eye iris tracking
      const pupilDx = snap.gazeX * 0.02;
      const pupilDy = snap.gazeY * 0.014;
      bust.eyeLeftIris.position.set(-0.16 + pupilDx, 0.22 + pupilDy, 0.468);
      bust.eyeRightIris.position.set(0.16 + pupilDx, 0.22 + pupilDy, 0.468);

      // Smoothly lerped state halo glow
      _targetHaloColor.setHex(HALO_COLOR_HEX[snap.expression]);
      _currentHaloColor.lerp(_targetHaloColor, 0.08);
      bust.haloMat.color.copy(_currentHaloColor);
      bust.haloMat.emissive.copy(_currentHaloColor);
      bust.haloMat.emissiveIntensity = isLiveRef.current
        ? 0.55 + snap.gestureEnergy * 0.65
        : 0.28;
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = typeof gl.fenceSync === 'function'
        ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync && typeof gl.deleteSync === 'function') gl.deleteSync(sync);
          return;
        }
        const status =
          sync && typeof gl.getSyncParameter === 'function'
            ? gl.getSyncParameter(sync, gl.SYNC_STATUS)
            : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync && typeof gl.deleteSync === 'function') gl.deleteSync(sync);
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      frameId = null;
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      applySnapshotToScene();
      renderer.render(scene, camera);
      if (probe.isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    const handleVisibility = () => {
      if (disposed) return;
      if (document.visibilityState === 'hidden') {
        if (frameId !== null) {
          window.cancelAnimationFrame(frameId);
          frameId = null;
        }
        if (timeoutId !== null) {
          window.clearTimeout(timeoutId);
          timeoutId = null;
        }
      } else if (frameId === null && timeoutId === null) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    tick();

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      resizeObserver?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      disposeObject3DTree(bust.bustGroup);
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  const expression = rabbiStateToExpression(state);
  const meta = RABBI_EXPRESSION_META[expression];

  const sizeClass = expanded
    ? 'h-full w-full min-h-0 flex-1 rounded-xl border border-amber-300/20 shadow-none'
    : fillHeight
      ? 'h-full w-full min-h-0 flex-1 rounded-xl border border-amber-300/25 shadow-md'
      : compact
        ? 'aspect-[16/9] max-h-[190px] md:aspect-square md:max-h-none shrink-0 rounded-2xl border border-amber-300/25 shadow-[0_8px_20px_rgba(0,0,0,0.4)]'
        : 'aspect-square shrink-0 rounded-2xl border border-amber-300/25 shadow-md';

  return (
    <div
      data-testid="rabbi-avatar-stage"
      data-avatar-mode="3d"
      data-rabbi-state={state}
      data-rabbi-expression={expression}
      data-stage-expanded={expanded ? 'true' : 'false'}
      onClick={onStageClick}
      style={{
        transform: 'translate3d(0, 0, 0)',
        willChange: 'transform',
        contain: 'layout style paint',
        isolation: 'isolate',
      }}
      className={`relative overflow-hidden bg-[#0C0F17] ${sizeClass}`}
    >
      {/* Dedicated WebGL canvas mount ref — decoupled from React state overlays */}
      <div
        ref={containerRef}
        data-testid="rabbi-3d-canvas-host"
        className="h-full w-full"
      />

      {expanded && expandOverlay}

      {/* Solid/rgba posture overlay (no backdrop-blur over WebGL) */}
      <div
        data-testid="rabbi-audio-overlay"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-2 bg-gradient-to-t from-[#090B11]/95 via-[#090B11]/55 to-transparent px-3 pb-2.5 pt-6"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              isLive ? 'bg-emerald-400' : 'bg-amber-400/70'
            }`}
          />
          <span className={`text-xs font-bold tracking-wide truncate ${meta.accentClass}`}>
            {meta.label}
          </span>
          <span dir="rtl" className="text-xs text-amber-100/70 font-serif shrink-0">
            {meta.labelHe}
          </span>
        </div>
        <span className="rounded border border-amber-300/30 bg-[#0A0E18]/85 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-200">
          3D
        </span>
      </div>
    </div>
  );
});

RabbiAvatar3D.displayName = 'RabbiAvatar3D';

export default RabbiAvatar3D;
