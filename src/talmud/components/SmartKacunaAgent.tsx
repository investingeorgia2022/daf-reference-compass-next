// @ts-nocheck
import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Mic, MicOff, X, Sparkles, Volume2, Loader2 } from 'lucide-react';

type AgentState = 'idle' | 'emerging' | 'listening' | 'thinking' | 'speaking' | 'dismissing';

const COPY = {
  ka: { listen: 'გისმენთ', start: 'დაიწყეთ საუბარი', stop: 'მოსმენის შეწყვეტა', thinking: 'ვფიქრობ…', speaking: 'გპასუხობთ…', listeningStatus: 'მოსმენის რეჟიმი აქტიურია', emerging: 'მოგესალმებით…', assistant: 'თქვენი პირადი AI დამხმარე', you: 'თქვენ:', placeholder: 'თქვით ან ჩაწერეთ ბრძანება…', send: 'გაგზავნა', close: 'დახურვა' },
  he: { listen: 'אני מקשיב', start: 'התחל לדבר', stop: 'עצור האזנה', thinking: 'חושב…', speaking: 'אני משיב…', listeningStatus: 'מצב ההאזנה פעיל', emerging: 'שלום וברוכים הבאים…', assistant: 'העוזר האישי שלכם מבוסס בינה מלאכותית', you: 'אתם:', placeholder: 'דברו או כתבו פקודה…', send: 'שליחה', close: 'סגירה' },
  en: { listen: 'I’m listening', start: 'Start speaking', stop: 'Stop listening', thinking: 'Thinking…', speaking: 'I’m answering…', listeningStatus: 'Listening is active', emerging: 'Hello, welcome…', assistant: 'Your personal AI assistant', you: 'You:', placeholder: 'Speak or type a command…', send: 'Send', close: 'Close' },
};

function GenieScene({ state, onDismiss }: { state: AgentState; onDismiss: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);
  const dismissStartRef = useRef<number | null>(null);

  useEffect(() => {
    const root = host.current;
    if (!root) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0.05, 10.4);
    camera.lookAt(0, -0.45, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(root.clientWidth || 360, root.clientHeight || 520);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    root.appendChild(renderer.domElement);

    // Drag to any screen edge to dismiss. A fast flick toward an edge also dismisses,
    // even when the gesture ends just before the character fully reaches it.
    let dragStart: { x: number; y: number } | null = null;
    let dragMoved = false;
    let lastPointer: { x: number; y: number; time: number } | null = null;
    let dismissing = false;
    const edgeMargin = 22;
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      dragStart = { x: event.clientX, y: event.clientY };
      lastPointer = { x: event.clientX, y: event.clientY, time: performance.now() };
      dragMoved = false; dismissing = false;
      root.setPointerCapture?.(event.pointerId); root.style.cursor = 'grabbing';
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragStart || dismissing) return;
      const dx = event.clientX - dragStart.x, dy = event.clientY - dragStart.y;
      if (Math.abs(dx) + Math.abs(dy) > 8) dragMoved = true;
      if (!dragMoved) return;
      root.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0)';
      const rect = root.getBoundingClientRect();
      const reachedEdge =
        (dx < 0 && rect.left <= edgeMargin) ||
        (dx > 0 && rect.right >= window.innerWidth - edgeMargin) ||
        (dy < 0 && rect.top <= edgeMargin) ||
        (dy > 0 && rect.bottom >= window.innerHeight - edgeMargin);
      if (reachedEdge) {
        dismissing = true; dragStart = null; onDismiss(); return;
      }
      lastPointer = { x: event.clientX, y: event.clientY, time: performance.now() };
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!dragStart) return;
      const now = performance.now();
      const previous = lastPointer;
      const dt = previous ? Math.max(1, now - previous.time) : 1;
      const vx = previous ? (event.clientX - previous.x) / dt : 0;
      const vy = previous ? (event.clientY - previous.y) / dt : 0;
      const rect = root.getBoundingClientRect();
      const fastFlick = Math.hypot(vx, vy) >= 0.75;
      const flickTowardEdge =
        (vx < -0.75 && rect.left < window.innerWidth * .35) ||
        (vx > .75 && rect.right > window.innerWidth * .65) ||
        (vy < -0.75 && rect.top < window.innerHeight * .35) ||
        (vy > .75 && rect.bottom > window.innerHeight * .65);
      if (dragMoved && fastFlick && flickTowardEdge) {
        dismissing = true; dragStart = null; onDismiss(); return;
      }
      dragStart = null; root.style.cursor = 'grab';
      if (dragMoved) root.style.transform = 'translate3d(0,0,0)';
      dragMoved = false; lastPointer = null;
    };
    const onDoubleClick = (event: MouseEvent) => { event.preventDefault(); onDismiss(); };
    root.style.pointerEvents = 'auto'; root.style.cursor = 'grab'; root.style.touchAction = 'none';
    root.addEventListener('pointerdown', onPointerDown); root.addEventListener('pointermove', onPointerMove);
    root.addEventListener('pointerup', onPointerUp); root.addEventListener('pointercancel', onPointerUp);
    root.addEventListener('dblclick', onDoubleClick);

    scene.add(new THREE.HemisphereLight(0xffe8ca, 0x171b22, 1.25));
    const key = new THREE.DirectionalLight(0xffe0c8, 2.0);
    key.position.set(3, 5, 6); scene.add(key);
    const rim = new THREE.PointLight(0x9ab5c9, 2.1, 16);
    rim.position.set(-4, 1, -2); scene.add(rim);
    const warm = new THREE.PointLight(0xffc28e, 5.5, 12);
    warm.position.set(0, -2.1, 2); scene.add(warm);

    const mat = (color: number, roughness = .55, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const gold = mat(0xc99b45, .24, .82);
    const goldLight = mat(0xffd98a, .22, .72);
    const robe = mat(0x090d15, .86, .02);
    const robeBlue = mat(0x171d27, .82, .02);
    const shirt = mat(0xe9e4d8, .9, 0);
    const skin = new THREE.MeshStandardMaterial({ color: 0xb98568, roughness: .94 });
    const skinLight = new THREE.MeshStandardMaterial({ color: 0xc99b7d, roughness: .92 });
    const hair = new THREE.MeshStandardMaterial({ color: 0xd4d0c5, roughness: .96 });
    const hairShadow = mat(0xaaa391, .9);
    const dark = mat(0x101522, .5);
    const eyeWhite = mat(0xe8dfd0, .55);
    const iris = mat(0x55402f, .48);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffc45d, transparent: true, opacity: .65 });

    const sphere = (parent: THREE.Object3D, radius: number, material: THREE.Material, pos: [number, number, number], scale: [number, number, number] = [1,1,1]) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 24), material);
      mesh.position.set(...pos); mesh.scale.set(...scale); parent.add(mesh); return mesh;
    };
    const tube = (parent: THREE.Object3D, points: THREE.Vector3[], radius: number, material: THREE.Material, segments = 32) => {
      const curve = new THREE.CatmullRomCurve3(points);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 8, false), material);
      parent.add(mesh); return mesh;
    };

    // The sage is built as a smooth, layered character rather than a stack of primitive blocks.
    const genie = new THREE.Group(); scene.add(genie);
    const robeShape = new THREE.LatheGeometry([
      new THREE.Vector2(.18, -1.75), new THREE.Vector2(.42, -1.58),
      new THREE.Vector2(.66, -1.15), new THREE.Vector2(.62, -.55),
      new THREE.Vector2(.48, -.12), new THREE.Vector2(.34, .02)
    ], 48);
    const torso = new THREE.Mesh(robeShape, robe); torso.position.y = -.15; genie.add(torso);
    const frontPanel = new THREE.Mesh(new THREE.ConeGeometry(.28, 1.48, 32), shirt);
    frontPanel.position.set(0, -.82, .34); frontPanel.scale.set(.72, 1, .2); genie.add(frontPanel);
    // A simple dark bekishe silhouette, with a visible white shirt front instead of a fantasy sash.
    for (let i = 0; i < 7; i++) {
      const stitch = new THREE.Mesh(new THREE.SphereGeometry(.025, 10, 8), goldLight);
      stitch.position.set(Math.sin(i * .52) * .42, -.35 - i * .17, .34 - Math.abs(Math.sin(i * .52)) * .06);
      genie.add(stitch);
    }
    const collar = new THREE.Mesh(new THREE.TorusGeometry(.25, .045, 12, 48), robeBlue);
    collar.rotation.x = Math.PI / 2; collar.position.set(0, -.02, .04); genie.add(collar);

    // Sleeves, forearms and open welcoming hands.
    const arms: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(side * .43, -.28, .02); genie.add(arm); arms.push(arm);
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(.19, .72, 8, 16), robeBlue);
      sleeve.rotation.z = side * -.72; sleeve.position.set(side * .22, -.25, 0); arm.add(sleeve);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(.17, .035, 10, 32), gold);
      cuff.rotation.z = side * -.72; cuff.position.set(side * .46, -.49, 0); arm.add(cuff);
      const hand = sphere(arm, .17, skinLight, [side * .53, -.59, .04], [.72, 1.18, .62]);
      for (let f = 0; f < 4; f++) {
        const finger = new THREE.Mesh(new THREE.CapsuleGeometry(.035, .13, 4, 8), skinLight);
        finger.position.set(side * (.45 + f * .075), -.78 - (f === 1 || f === 2 ? .02 : 0), .07);
        finger.rotation.z = side * -.12; arm.add(finger);
      }
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(.04, .12, 4, 8), skinLight);
      thumb.position.set(side * .37, -.65, .14); thumb.rotation.z = side * -.8; arm.add(thumb);
    }

    // Head and a warm, expressive elderly face.
    const headGroup = new THREE.Group(); headGroup.position.set(0, .72, .08); genie.add(headGroup);
    sphere(headGroup, .49, skin, [0, 0, 0], [.84, 1.08, .78]);
    sphere(headGroup, .30, skin, [0, -.22, .19], [.94, .72, .76]);
    sphere(headGroup, .16, skinLight, [0, -.36, .29], [.9, .55, .55]);
    for (const side of [-1, 1]) {
      sphere(headGroup, .17, skin, [side * .31, -.13, .22], [.72, .78, .62]);
      sphere(headGroup, .12, skin, [side * .39, .04, -.01], [.55, .9, .65]);
    }
    sphere(headGroup, .18, skinLight, [0, -.22, .35], [1.15, .7, .5]);
    for (const side of [-1, 1]) {
      sphere(headGroup, .105, skin, [side * .43, -.02, .02], [.72, 1.1, .7]);
      sphere(headGroup, .078, eyeWhite, [side * .19, .07, .402], [1, .62, .38]);
      sphere(headGroup, .034, iris, [side * .19, .065, .433], [.85, .9, .5]);
      sphere(headGroup, .016, dark, [side * .19, .065, .451], [1,1,.6]);
      sphere(headGroup, .009, eyeWhite, [side * .2 - .01, .079, .46], [1,1,.5]);
      const brow = tube(headGroup, [
        new THREE.Vector3(side * .08, .22, .42),
        new THREE.Vector3(side * .2, .27, .44),
        new THREE.Vector3(side * .32, .22, .39)
      ], .025, hairShadow, 16);
      brow.scale.set(1, .8, 1);
      // Long white peyot curling beside the ears.
      const peyah = tube(headGroup, [
        new THREE.Vector3(side * .43, .05, .08),
        new THREE.Vector3(side * .53, -.18, .2),
        new THREE.Vector3(side * .49, -.42, .24),
        new THREE.Vector3(side * .39, -.5, .3)
      ], .075, hair, 28);
      peyah.rotation.z = side * -.08;
    }
    // Subtle eyelids, age lines and natural facial definition.
    for (const side of [-1, 1]) {
      tube(headGroup, [new THREE.Vector3(side * .105, .135, .425), new THREE.Vector3(side * .19, .16, .45), new THREE.Vector3(side * .275, .13, .425)], .014, hairShadow, 14);
      tube(headGroup, [new THREE.Vector3(side * .12, -.015, .414), new THREE.Vector3(side * .2, -.035, .42), new THREE.Vector3(side * .28, -.015, .39)], .009, hairShadow, 12);
      tube(headGroup, [new THREE.Vector3(side * .31, -.22, .37), new THREE.Vector3(side * .35, -.28, .35), new THREE.Vector3(side * .31, -.33, .36)], .012, hairShadow, 12);
    }
    // A softly modeled nose bridge and nostrils give the face more natural depth.
    sphere(headGroup, .055, skin, [0, .015, .445], [.72, 1.6, .62]);
    for (const side of [-1, 1]) sphere(headGroup, .025, hairShadow, [side * .055, -.105, .485], [.8, .45, .45]);

    // Nose, smile and cheek warmth.
    sphere(headGroup, .095, skinLight, [0, -.03, .48], [.7, 1.35, .7]);
    tube(headGroup, [new THREE.Vector3(-.13, -.24, .43), new THREE.Vector3(0, -.28, .47), new THREE.Vector3(.13, -.24, .43)], .018, hairShadow, 18);
    sphere(headGroup, .11, new THREE.MeshStandardMaterial({ color: 0xc98272, roughness: .9, transparent: true, opacity: .24 }), [-.31, -.13, .32], [1, .65, .3]);
    sphere(headGroup, .11, new THREE.MeshStandardMaterial({ color: 0xc98272, roughness: .9, transparent: true, opacity: .24 }), [.31, -.13, .32], [1, .65, .3]);

    // Full flowing silver beard, with individual sculpted locks and moustache.
    const beardBase = new THREE.Mesh(new THREE.SphereGeometry(.31, 48, 32), hair);
    beardBase.position.set(0, -.42, .29); beardBase.scale.set(1.02, 1.35, .68); headGroup.add(beardBase);
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * .065;
      const lockMass = sphere(headGroup, .12, i % 3 === 0 ? hairShadow : hair, [x, -.72 - Math.abs(x) * .18, .35], [.72, 1.9, .62]);
      lockMass.rotation.z = -x * .38;
    }
    // Layered, finer beard strands soften the silhouette and catch the rim light.
    for (let i = 0; i < 37; i++) {
      const x = (i - 18) * .017;
      tube(headGroup, [
        new THREE.Vector3(x, -.38, .535 - Math.abs(x) * .16),
        new THREE.Vector3(x * 1.12, -.68, .535 - Math.abs(x) * .13),
        new THREE.Vector3(x * .78, -1.08, .455)
      ], .006 + (1 - Math.abs(x)) * .003, i % 5 === 0 ? hairShadow : hair, 20);
    }
    for (let i = 0; i < 11; i++) {
      const x = (i - 5) * .052;
      const lock = tube(headGroup, [
        new THREE.Vector3(x, -.34 - Math.abs(x) * .12, .53 - Math.abs(x) * .12),
        new THREE.Vector3(x * 1.08, -.62, .55 - Math.abs(x) * .1),
        new THREE.Vector3(x * .72, -1.03 - (5 - Math.abs(i - 5)) * .012, .48)
      ], .025 + (1 - Math.abs(x)) * .012, i % 3 === 0 ? hairShadow : hair, 20);
      lock.rotation.z = x * .16;
    }
    for (const side of [-1, 1]) {
      const moustache = new THREE.Mesh(new THREE.CapsuleGeometry(.052, .19, 8, 16), hair);
      moustache.position.set(side * .13, -.29, .56); moustache.rotation.z = side * -.35; moustache.scale.set(1, .8, .7); headGroup.add(moustache);
    }

    // Traditional black wide-brim hat worn by a learned Orthodox Jewish sage.
    const hat = mat(0x080a0f, .72, .02);
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(.58, .62, .055, 64), hat);
    hatBrim.position.set(0, .43, -.015); hatBrim.scale.set(1, 1, .88); headGroup.add(hatBrim);
    const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(.34, .39, .42, 48), hat);
    hatCrown.position.set(0, .65, -.015); hatCrown.scale.set(1, 1, .9); headGroup.add(hatCrown);
    const hatBand = new THREE.Mesh(new THREE.TorusGeometry(.365, .012, 8, 48), hairShadow);
    hatBand.position.set(0, .48, -.015); hatBand.rotation.x = Math.PI / 2; headGroup.add(hatBand);

    // Ornate antique bottle with a real glass-like silhouette.
    const bottle = new THREE.Group(); scene.add(bottle);
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x4b7c83, metalness: .18, roughness: .12, transmission: .35, transparent: true, opacity: .72, thickness: .7, ior: 1.35 });
    const bottleShape = new THREE.LatheGeometry([
      new THREE.Vector2(0, -.72), new THREE.Vector2(.32, -.72), new THREE.Vector2(.54, -.53),
      new THREE.Vector2(.58, -.18), new THREE.Vector2(.48, .18), new THREE.Vector2(.27, .36),
      new THREE.Vector2(.19, .4), new THREE.Vector2(.17, .67), new THREE.Vector2(.23, .7),
      new THREE.Vector2(.23, .78), new THREE.Vector2(.14, .8), new THREE.Vector2(.14, .68),
      new THREE.Vector2(0, .68)
    ], 64);
    const bottleBody = new THREE.Mesh(bottleShape, glass); bottleBody.position.y = -2.1; bottle.add(bottleBody);
    const bottleFoot = new THREE.Mesh(new THREE.TorusGeometry(.36, .045, 12, 64), gold);
    bottleFoot.position.y = -2.78; bottle.add(bottleFoot);
    const neckRing = new THREE.Mesh(new THREE.TorusGeometry(.2, .045, 12, 48), goldLight);
    neckRing.position.y = -1.42; bottle.add(neckRing);
    const stopper = new THREE.Mesh(new THREE.SphereGeometry(.19, 24, 16), gold);
    stopper.scale.set(.8, 1.25, .8); stopper.position.y = -1.3; bottle.add(stopper);
    for (let i = 0; i < 6; i++) {
      const jewel = sphere(bottle, .045, goldLight, [Math.cos(i * Math.PI / 3) * .5, -2.1 + Math.sin(i * Math.PI / 3) * .35, .43]);
    }

    // Magical smoke: layered curling ribbons and warm sparks.
    const smoke = new THREE.Group(); scene.add(smoke);
    const smokeMaterial = new THREE.MeshBasicMaterial({ color: 0x8a9694, transparent: true, opacity: .075, depthWrite: false });
    for (let strand = 0; strand < 2; strand++) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 22; i++) {
        const t = i / 21;
        const a = t * Math.PI * 3 + strand * Math.PI / 2;
        pts.push(new THREE.Vector3(Math.cos(a) * (.12 + t * .34), -1.72 + t * 1.8, Math.sin(a) * (.10 + t * .14)));
      }
      tube(smoke, pts, .018 + strand * .004, smokeMaterial, 80);
    }
    const sparks: THREE.Mesh[] = [];
    for (let i = 0; i < 9; i++) {
      const spark = new THREE.Mesh(new THREE.SphereGeometry(.012 + Math.random() * .009, 8, 8), glowMat);
      spark.userData = { phase: Math.random() * Math.PI * 2, radius: .45 + Math.random() * .85, speed: .55 + Math.random() * .75, height: Math.random() * 2.8 };
      sparks.push(spark); scene.add(spark);
    }
    const halo = new THREE.Mesh(new THREE.TorusGeometry(.82, .009, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0 }));
    halo.position.set(0, .25, -0.25); scene.add(halo);

    const clock = new THREE.Clock();
    let raf = 0, alive = true;
    const resize = () => {
      const w = Math.max(1, root.clientWidth), h = Math.max(1, root.clientHeight);
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
    };
    const observer = new ResizeObserver(resize); observer.observe(root);
    const tick = () => {
      if (!alive) return;
      const t = clock.getElapsedTime();
      // A restrained, weighted entrance: rise, slight overshoot, then settle.
      const introLinear = THREE.MathUtils.smoothstep(t, .12, 2.35);
      const settle = Math.exp(-Math.max(0, t - .9) * 2.8) * Math.sin(Math.max(0, t - .9) * 7.2) * .045;
      const intro = THREE.MathUtils.clamp(introLinear + settle, 0, 1.025);
      if (stateRef.current === 'dismissing' && dismissStartRef.current === null) dismissStartRef.current = t;
      if (stateRef.current !== 'dismissing') dismissStartRef.current = null;
      const dismissal = dismissStartRef.current === null ? 0 : THREE.MathUtils.smoothstep(t, dismissStartRef.current, dismissStartRef.current + .72);
      const breathing = Math.sin(t * 1.35) * .006;
      genie.position.y = -3.05 + intro * 3.42 * (1 - dismissal) + breathing;
      genie.rotation.y = Math.sin(t * .27) * .035;
      genie.rotation.z = Math.sin(t * .42) * .006;
      genie.scale.setScalar(.78 + intro * .04 - dismissal * .025);
      headGroup.rotation.y = Math.sin(t * .21) * .012;
      headGroup.rotation.x = Math.sin(t * .31) * .006;
      // One brief, natural blink at irregularly spaced intervals.
      const blinkPulse = (at: number) => Math.exp(-Math.pow((t - at) / .075, 2));
      const blink = Math.max(blinkPulse(3.1), blinkPulse(7.8), blinkPulse(12.6), blinkPulse(18.2));
      headGroup.children.forEach((part: any) => {
        if (part.geometry?.type === 'SphereGeometry' && part.material === eyeWhite) part.scale.y = .62 * (1 - blink * .88);
      });
      arms[0].rotation.z = -.18 + Math.sin(t * .55) * .012;
      arms[1].rotation.z = .18 - Math.sin(t * .55) * .012;
      bottle.visible = intro < .92 || dismissal > .04;
      bottle.rotation.y = Math.sin(t * .8) * .08;
      bottle.position.y = Math.sin(t * 1.2) * .025;
      bottleBody.material.opacity = .72 * Math.max(1 - THREE.MathUtils.smoothstep(intro, .72, .94), dismissal);
      smoke.visible = intro < .99 || dismissal < .98;
      smoke.rotation.y = t * .24;
      smoke.scale.setScalar((1 + Math.sin(t * 2) * .04) * (1 + dismissal * .45));
      for (const spark of sparks) {
        const d = spark.userData;
        const a = t * d.speed + d.phase;
        spark.position.set(Math.cos(a) * d.radius * (1 - intro * .45), -2.1 + d.height + Math.sin(t * 1.5 + d.phase) * .12, Math.sin(a) * .42);
        spark.material.opacity = (1 - intro) * .28 + (stateRef.current === 'listening' ? .07 : .012);
      }
      halo.material.opacity = 0;
      halo.scale.setScalar(1 + Math.sin(t * 1.2) * .025);
      halo.rotation.z = t * .12;
      warm.intensity = stateRef.current === 'listening' ? 7.5 : stateRef.current === 'speaking' ? 8.5 : 5.5;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      alive = false; cancelAnimationFrame(raf); observer.disconnect();
      root.removeEventListener('pointerdown', onPointerDown); root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerup', onPointerUp); root.removeEventListener('pointercancel', onPointerUp);
      root.removeEventListener('dblclick', onDoubleClick);
      scene.traverse((obj: any) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m: any) => m.dispose());
      });
      renderer.dispose(); renderer.domElement.remove();
    };
  }, []);
  return <div ref={host} className="h-full min-h-[340px] w-full max-w-[420px] mx-auto" aria-label="3D wise bearded sage emerging from an ornate magical bottle" />;
}
function speak(text: string, lang: string, onEnd?: () => void) {
  if (!('speechSynthesis' in window) || !text.trim()) { onEnd?.(); return; }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang === 'he' ? 'he-IL' : lang === 'en' ? 'en-US' : 'ka-GE';
  utterance.rate = .96; utterance.pitch = .92;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
}

export function SmartKacunaAgent() {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<'ka' | 'he' | 'en'>('ka');
  const [state, setState] = useState<AgentState>('idle');
  const [text, setText] = useState('');
  const [transcript, setTranscript] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const recognition = useRef<any>(null);
  const openTimer = useRef<number | null>(null);
  const [supported, setSupported] = useState(false);
  const stateRef = useRef<AgentState>(state);
  const requestController = useRef<AbortController | null>(null);
  const dismissTimer = useRef<number | null>(null);
  stateRef.current = state;
  const copy = COPY[lang];

  useEffect(() => {
    const w = window as any;
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    const stored = localStorage.getItem('smart-kacuna-lang');
    if (stored === 'ka' || stored === 'he' || stored === 'en') setLang(stored);
    return () => {
      if (openTimer.current !== null) window.clearTimeout(openTimer.current);
      recognition.current?.stop?.();
      requestController.current?.abort();
      window.speechSynthesis?.cancel?.();
    };
  }, []);

  const openAgent = () => {
    requestController.current?.abort();
    setOpen(true); setError(''); setAnswer('');
    if (openTimer.current !== null) window.clearTimeout(openTimer.current);
    // Start speech recognition synchronously from the original button gesture;
    // browsers may reject microphone startup after an animation timeout.
    startListening();
    setState('emerging');
    openTimer.current = window.setTimeout(() => {
      openTimer.current = null;
      setState('listening');
    }, 1150);
  };

  const dismissAgent = useCallback((animated = true) => {
    if (openTimer.current !== null) { window.clearTimeout(openTimer.current); openTimer.current = null; }
    recognition.current?.stop?.();
    requestController.current?.abort(); requestController.current = null;
    window.speechSynthesis?.cancel?.();
    if (dismissTimer.current !== null) window.clearTimeout(dismissTimer.current);
    if (!animated) { setOpen(false); setState('idle'); return; }
    setState('dismissing');
    dismissTimer.current = window.setTimeout(() => {
      dismissTimer.current = null; setOpen(false); setState('idle');
    }, 980);
  }, []);

  const runNavigation = useCallback((command: string) => {
    const q = command.normalize('NFKC').toLocaleLowerCase();
    const map = [
      { words: ['თორას ai', 'torah ai', 'רב הבינה', 'רב ai', 'בינה מלאכותית'], keys: ['Torah AI', 'AI Rabbi', 'თორას AI'] },
      { words: ['ჩავრუთა', 'chavruta', 'חברותא', 'בית מדרש'], keys: ['Chavruta', 'ჩავრუთა', 'חברותא'] },
      { words: ['კალენდარ', 'calendar', 'לוח שנה', 'יומן'], keys: ['Calendar', 'კალენდარი'] },
      { words: ['ბიბლიოთეკ', 'library', 'ספרייה', 'ספרים'], keys: ['Library', 'ბიბლიოთეკა'] },
      { words: ['დაფა', 'დაფზე', 'dashboard', 'בית', 'לוח בקרה'], keys: ['Dashboard', 'דף הבית', 'დაფა'] },
    ];
    const match = map.find(item => item.words.some(word => q.includes(word)));
    const keys = match?.keys ?? [command.replace(/^(გადამიყვანე|გადადი|გახსენი|פתח|פתחי|עבור|עברי|קח אותי אל|open|go to|navigate to)\s*/i, '').trim()];
    const candidates = Array.from(document.querySelectorAll('button,a,[role="button"]')) as HTMLElement[];
    const target = candidates.find(el => {
      const label = (el.innerText || el.getAttribute('aria-label') || '').toLocaleLowerCase();
      return label && keys.some(key => label.includes(key.toLocaleLowerCase()));
    });
    if (target) { target.click(); return lang === 'he' ? 'מעביר אותך למקטע המבוקש.' : lang === 'en' ? 'Opening the requested section.' : 'გადავდივარ მოთხოვნილ განყოფილებაში.'; }
    return '';
  }, [lang]);

  const ask = useCallback(async (question: string) => {
    const clean = question.trim();
    if (!clean) return;
    const normalized = clean.normalize('NFKC').toLocaleLowerCase();
    const dismissWords = ['გაქრი', 'დაიმალე', 'წადი', 'დამემშვიდობე', 'ნახვამდის', 'აღარ მჭირდები', 'გეყოფა', 'תיעלם', 'תתחבא', 'לך', 'להתראות', 'סיימנו', 'מספיק', 'disappear', 'go away', 'goodbye', 'hide yourself', 'close yourself', 'dismiss'];
    if (dismissWords.some(word => normalized.includes(word))) { dismissAgent(true); return; }
    setTranscript(clean); setText(''); setAnswer(''); setError(''); setState('thinking');
    const nav = /^(გადამიყვანე|გადადი|გახსენი|פתח|פתחי|עבור|עברי|קח אותי אל|open|go to|navigate to)/i.test(clean);
    if (nav) {
      const result = runNavigation(clean);
      if (result) { setAnswer(result); setState('speaking'); speak(result, lang, () => setState('listening')); return; }
    }
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    let collected = '';
    try {
      const res = await fetch('/api/torah/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ question: clean, lang, scope: 'all', provider: 'auto', history: [], mode: 'qa', studyLevel: 'intermediate' }),
      });
      if (!res.ok) throw new Error('პასუხის მიღება ვერ მოხერხდა (' + res.status + ')');
      const reader = res.body?.getReader();
      if (!reader) throw new Error('პასუხის ნაკადი მიუწვდომელია.');
      const decoder = new TextDecoder(); let buffer = '';
      while (true) {
        const part = await reader.read(); if (part.done) break;
        buffer += decoder.decode(part.value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/); buffer = blocks.pop() || '';
        for (const block of blocks) {
          const line = block.split(/\r?\n/).find(x => x.startsWith('data:'));
          if (!line) continue;
          try {
            const event = JSON.parse(line.slice(5).trim());
            const delta = event.delta || event.text || event.content || event.answer || event.answerKa || '';
            if (typeof delta === 'string' && delta) collected += delta;
            if (event.type === 'done' && typeof event.answer === 'string') collected = event.answer;
            if (event.type === 'error') throw new Error(event.message || 'AI შეცდომა');
          } catch (e) { if (e instanceof Error && e.message !== 'Unexpected end of JSON input') throw e; }
        }
      }
      if (controller.signal.aborted || stateRef.current === 'idle') return;
      if (!collected.trim()) collected = lang === 'he' ? 'התשובה ריקה. אנא נסו לשאול שוב.' : lang === 'en' ? 'The answer was empty. Please ask again.' : 'პასუხი ცარიელია. გთხოვთ, კითხვა კიდევ ერთხელ დამისვათ.';
      setAnswer(collected); setState('speaking');
      speak(collected, lang, () => { if (stateRef.current !== 'idle') setState('listening'); });
    } catch (e: any) {
      if (controller.signal.aborted || e?.name === 'AbortError') return;
      const message = e?.message || (lang === 'he' ? 'אירעה שגיאה.' : lang === 'en' ? 'Something went wrong.' : 'დაფიქსირდა შეცდომა.');
      setError(message); setState('listening');
    } finally {
      if (requestController.current === controller) requestController.current = null;
    }
  }, [lang, runNavigation, dismissAgent]);

  const startListening = () => {
    const w = window as any;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { setError('ამ ბრაუზერში ხმოვანი ამოცნობა მიუწვდომელია. გამოიყენეთ Chrome ან Edge.'); return; }
    recognition.current?.stop?.();
    const rec = new Ctor(); recognition.current = rec;
    rec.lang = lang === 'he' ? 'he-IL' : lang === 'en' ? 'en-US' : 'ka-GE';
    rec.continuous = false; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.onresult = (event: any) => {
      let finalText = ''; let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const part = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) finalText += part; else interim += part;
      }
      setText(finalText || interim);
      if (finalText.trim()) void ask(finalText);
    };
    rec.onerror = (event: any) => { if (event.error !== 'no-speech') setError('მიკროფონის შეცდომა: ' + event.error); setState('listening'); };
    rec.onend = () => { if (stateRef.current !== 'thinking' && stateRef.current !== 'speaking' && stateRef.current !== 'dismissing' && stateRef.current !== 'idle') setState('listening'); };
    try { rec.start(); setError(''); setState('listening'); } catch { setError('მიკროფონი ვერ ჩაირთო.'); }
  };

  useEffect(() => {
    const handleOpenRequest = () => openAgent();
    window.addEventListener('smart-kacuna:open', handleOpenRequest);
    return () => window.removeEventListener('smart-kacuna:open', handleOpenRequest);
  }, []);

  const close = () => dismissAgent(false);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return <>
    {open && <div className="pointer-events-none fixed inset-0 z-[130] flex items-center justify-center overflow-hidden bg-transparent" role="dialog" aria-modal="false" aria-label="ჭკვიანი კაცუნა">
      <button type="button" onClick={close} aria-label="ჭკვიანი კაცუნას დახურვა" title="დახურვა" className="pointer-events-auto absolute left-[calc(50%+112px)] top-[calc(50%-158px)] z-20 flex h-6 w-6 items-center justify-center rounded-full border border-amber-200/25 bg-slate-950/45 text-amber-100/75 shadow-sm backdrop-blur-sm transition hover:border-amber-200/60 hover:bg-slate-900/80 hover:text-amber-100 focus:outline-none focus:ring-1 focus:ring-amber-200/50"><X className="h-3 w-3" /></button>
      <div className="pointer-events-none h-[min(68vh,600px)] w-full max-w-[420px]">
        <GenieScene state={state} onDismiss={() => dismissAgent(true)}/>
      </div>
      <span className="sr-only" aria-live="polite">{state === 'thinking' ? copy.thinking : state === 'speaking' ? copy.speaking : copy.listen}</span>
    </div>}
  </>;
}
