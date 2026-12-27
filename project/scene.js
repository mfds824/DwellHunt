// The live 3D stage: sky and time of day, camera moves between views, animation loop.
import { homeOn } from './project.js';
import * as THREE from 'three';
import { FH, makeMaterials, makeTower, makeCity, makePlate, wave } from './build.js';
import { units, toXZ, roomView, rooms } from './plan.js';

const { lerp, clamp, damp } = THREE.MathUtils;
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// hour, sky top, horizon, sun colour, sun strength, ambient, night
const SKY = [
  [5.5, '#23324d', '#8d7f88', '#ff9a5e', .1, .5, .8], [6.4, '#6586ad', '#f0c49c', '#ffb273', 1.9, .8, .15], [8, '#5a9ad0', '#e6e6e0', '#ffe3bd', 3.3, 1, 0],
  [12, '#3f86c6', '#dde8ea', '#fff3e0', 3.9, 1.1, 0], [16, '#4f8fc6', '#e6e4dc', '#ffe0b0', 3.9, 1, 0], [17.4, '#76809f', '#f2b67c', '#ffa254', 3.1, .8, .12],
  [18.2, '#2b3f62', '#d5835c', '#ff7a45', .5, .5, .7], [18.9, '#0d2036', '#34495a', '#9db8dc', .35, .3, 1], [20.5, '#071220', '#14293a', '#9db8dc', .55, .26, 1],
].map(k => [k[0], new THREE.Color(k[1]), new THREE.Color(k[2]), new THREE.Color(k[3]), ...k.slice(4)]);

export function createStage(canvas, { floors, reduced = false, onFrame = () => {} }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  let dpr = Math.min(devicePixelRatio || 1, 2); renderer.setPixelRatio(dpr);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, .1, 6000);
  scene.fog = new THREE.Fog('#fff', 350, 2300);

  /* sky */
  const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sun: { value: V(0, 1, 0) }, night: { value: 0 }, low: { value: 0 } };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 top,hor,sunC,sun;uniform float night,low;
      float h(vec3 p){return fract(sin(dot(p,vec3(12.98,78.23,37.7)))*43758.5);}
      void main(){vec3 n=normalize(d);float y=max(n.y,0.);vec3 c=mix(hor,top,smoothstep(-.02,.42,y));
      float s=max(dot(n,sun),0.);c+=sunC*(pow(s,6.)*.16+pow(s,420.)*2.2)*(1.-night);
      vec3 g=floor(n*520.);c+=step(.9988,h(g))*night*smoothstep(.05,.4,y)*.7;
      if(low>.5&&n.y<0.)c=mix(hor*.8,vec3(.16,.2,.1)*(1.-night*.85),smoothstep(0.,-.25,n.y));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4800, 32, 20), skyMat); dome.frustumCulled = false; scene.add(dome);
  const envScene = new THREE.Scene(), envMat = skyMat.clone(); envMat.uniforms = { ...skyU, low: { value: 1 } }; envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), envMat));
  const pmrem = new THREE.PMREMGenerator(renderer); let envRT, envAt = -9;

  const sun = new THREE.DirectionalLight('#fff', 3), hemi = new THREE.HemisphereLight('#fff', '#8a8a66', 1);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = .05; scene.add(sun, sun.target, hemi);

  /* world */
  const mats = makeMaterials(), { first, last } = floors;
  const tower = makeTower(mats, first, last), city = makeCity(mats), plate = makePlate(mats);
  scene.add(tower.group, city.group, plate.group); plate.group.visible = false;
  const bulbs = [0, 1, 2, 3].map(() => { const l = new THREE.PointLight('#ffc68a', 0, 16, 1.6); plate.group.add(l); return l; });

  /* fireworks */
  const FN = 900, fp = new Float32Array(FN * 3), fc = new Float32Array(FN * 3), fv = new Float32Array(FN * 3), fgeo = new THREE.BufferGeometry();
  fgeo.setAttribute('position', new THREE.BufferAttribute(fp, 3)); fgeo.setAttribute('color', new THREE.BufferAttribute(fc, 3));
  const dot = document.createElement('canvas'); dot.width = dot.height = 32; { const c = dot.getContext('2d'), q = c.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, '#fff'); q.addColorStop(.35, 'rgba(255,255,255,.7)'); q.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = q; c.fillRect(0, 0, 32, 32); }
  const fire = new THREE.Points(fgeo, new THREE.PointsMaterial({ size: 4.6, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false })); fire.frustumCulled = false; fire.visible = false; scene.add(fire);
  const shells = [0, 1, 2].map(i => ({ i, t: 9 + i * .9, c: new THREE.Color() })), hues = [.1, .47, .06, .13];
  function burst(s) {
    s.t = 0; s.life = 2.6; s.c.setHSL(hues[Math.floor(Math.random() * 4)], .75, .68);
    const side = s.i === 1 ? 1 : -1, x = side * (34 + Math.random() * 26), y = 112 + Math.random() * 38, z = -20 + Math.random() * 20;
    for (let k = s.i * 300; k < s.i * 300 + 300; k++) { const a = Math.random() * 6.283, u = Math.random() * 2 - 1, q = Math.sqrt(1 - u * u), v = 17 + Math.random() * 5; fp.set([x, y, z], k * 3); fv.set([Math.cos(a) * q * v, u * v, Math.sin(a) * q * v], k * 3); }
  }

  /* state */
  const st = {
    mode: 'overview', floor: floors.start, floorNow: floors.start, unit: 'A', room: 'Living', time: 15.5, timeNow: 15.5, lights: true, lightNow: 0,
    az: .62, el: 0, azT: .62, elT: 0, yaw: 0, pitch: 0, yawT: 0, pitchT: 0, slide: 0, inside: 0, bulge: 0, glow: 0, wall: .55, rise: last + 3, riseGo: false, spin: true,
  };
  const pose = { p: V(), t: V(), fov: 32, ox: 0, oy: 0 }, from = { p: V(), t: V(), fov: 32, ox: 0, oy: 0, rel: false }, live = { p: V(), t: V(), fov: 32, ox: 0, oy: 0 };
  let k = 1, dur = 1.6, delay = 0, w = 1, h = 1, night = 0, sunK = '';
  const plateMode = m => m === 'plan' || m === 'inside';

  function target(o) {
    const a = w / h, tall = a < .8, y = (st.floorNow - 1) * FH;
    o.ox = o.oy = 0;
    if (st.mode === 'overview' || st.mode === 'done' || st.mode === 'request') {
      const near = st.mode === 'request' ? .82 : 1, d = tall ? 455 : 306 * near;
      o.fov = 32; o.t.set(0, st.mode === 'overview' ? 64 : 72, 0);
      const e = .1 + st.el; o.p.set(Math.sin(st.az) * Math.cos(e) * d, o.t.y + Math.sin(e) * d, Math.cos(st.az) * Math.cos(e) * d);
      o.ox = tall ? 0 : -.17; o.oy = tall ? (st.mode === 'overview' ? .025 : st.mode === 'done' ? .04 : .1) : 0;
    } else if (st.mode === 'floor') {
      const d = tall ? 165 : 104; o.fov = 32; o.t.set(0, y + 1.6, 0);
      const e = .1 + st.el * .6; o.p.set(Math.sin(st.az) * Math.cos(e) * d, o.t.y + Math.sin(e) * d, Math.cos(st.az) * Math.cos(e) * d);
      o.ox = tall ? -.4 : -.2; o.oy = tall ? -.02 : 0;
    } else if (st.mode === 'plan') {
      const [cx, cz] = toXZ(st.unit, 8, 7), f = tall ? .8 : .3, d = tall ? 108 : 78, az = -.36 + st.az - .62, e = clamp(1.02 + st.el, .5, 1.5);
      o.fov = 34; o.t.set(cx * f, y, plate.group.position.z + cz * f); o.p.set(o.t.x + Math.sin(az) * Math.cos(e) * d, y + Math.sin(e) * d, o.t.z + Math.cos(az) * Math.cos(e) * d);
      o.ox = tall ? 0 : -.15; o.oy = tall ? .12 : 0;
    } else {
      const v = roomView(st.unit, st.room), [ex, ez] = toXZ(st.unit, ...v.eye), [lx, lz] = toXZ(st.unit, ...v.look), pz = plate.group.position.z;
      const base = Math.atan2(lx - ex, lz - ez) + st.yaw, p = -.07 + st.pitch;
      o.fov = tall ? 82 : v.fov; o.p.set(ex, y + 1.55, pz + ez); o.t.set(ex + Math.sin(base) * Math.cos(p) * 4, y + 1.55 + Math.sin(p) * 4, pz + ez + Math.cos(base) * Math.cos(p) * 4);
    }
  }
  function begin(d, wait = 0) {
    from.p.copy(live.p); from.t.copy(live.t); from.fov = live.fov; from.ox = live.ox; from.oy = live.oy; from.rel = plate.group.visible && st.slide > .02;
    if (from.rel) { from.p.sub(plate.group.position); from.t.sub(plate.group.position); }
    k = reduced ? 1 : 0; dur = d; delay = reduced ? 0 : wait;
  }

  function daylight(dt) {
    st.timeNow = reduced ? st.time : damp(st.timeNow, st.time, 5, dt);
    const t = clamp(st.timeNow, 5.5, 20.5); let i = 0; while (i < SKY.length - 2 && SKY[i + 1][0] < t) i++;
    const a = SKY[i], b = SKY[i + 1], q = (t - a[0]) / (b[0] - a[0]);
    skyU.top.value.lerpColors(a[1], b[1], q); skyU.hor.value.lerpColors(a[2], b[2], q); skyU.sunC.value.lerpColors(a[3], b[3], q);
    night = lerp(a[6], b[6], q); skyU.night.value = night; const amb = lerp(a[5], b[5], q);
    const moon = t > 18.45, an = clamp((t - 6) / 12.2, .03, .97) * Math.PI, dir = moon ? V(-.45, .6, .62) : V(Math.cos(an), Math.max(.09, Math.sin(an) * .95), .5); dir.normalize();
    skyU.sun.value.copy(dir); sun.color.copy(skyU.sunC.value); sun.intensity = lerp(a[4], b[4], q) * (Math.abs(t - 18.45) < .12 ? Math.abs(t - 18.45) / .12 : 1);
    const inn = st.inside, close = st.slide * (1 - inn); scene.fog.color.copy(skyU.hor.value); scene.fog.near = lerp(st.mode === 'floor' ? 170 : 300, 62, close); scene.fog.far = lerp(st.mode === 'floor' ? 1500 : 2300, 190, close);
    hemi.color.copy(skyU.hor.value).lerp(new THREE.Color('#fff'), .4); hemi.intensity = amb * lerp(.75, 1.25, inn); hemi.groundColor.set(inn > .5 ? '#cdbda6' : '#8b8b74');
    renderer.toneMappingExposure = lerp(lerp(.92, 1.25, night), lerp(1.12, 1.2, night), inn);
    city.setNight(night);
    if (Math.abs(t - envAt) > .12) { envAt = t; const old = envRT; envRT = pmrem.fromScene(envScene, .02); scene.environment = envRT.texture; old?.dispose(); }
    for (const m in mats) mats[m].envMapIntensity = lerp(1, m === 'glass' || m === 'water' ? 1 : .32, Math.max(inn, 0)) * lerp(.8, .9, night);
    // shadow box follows what is on screen
    const near = plateMode(st.mode), c = near ? V(0, plate.group.position.y, plate.group.position.z) : V(0, 62, 8), e = st.mode === 'inside' ? 21 : near ? 24 : 105;
    const key = e + '|' + dir.toArray().map(n => n.toFixed(3)) + '|' + c.toArray().map(n => n.toFixed(1)); sun.target.position.copy(c); sun.position.copy(c).addScaledVector(dir, 260);
    if (key !== sunK) { sunK = key; const s = sun.shadow.camera; s.left = s.bottom = -e; s.right = s.top = e; s.near = 40; s.far = 480; s.updateProjectionMatrix(); sun.shadow.bias = near ? -.0004 : -.0006; }
  }

  function step(dt) {
    dt = Math.min(dt, .1);
    if (st.spin && st.mode !== 'plan' && st.mode !== 'floor' && !reduced) st.azT += dt * .035;
    const D = (a, b, s) => reduced ? b : damp(a, b, s, dt);
    st.az = D(st.az, st.azT, 6); st.el = D(st.el, st.elT, 6); st.yaw = D(st.yaw, st.yawT, 9); st.pitch = D(st.pitch, st.pitchT, 9); st.floorNow = D(st.floorNow, st.floor, 7);
    const pm = plateMode(st.mode), inn = st.mode === 'inside';
    if (st.riseGo) { st.rise += dt * 8.5; if (st.rise >= last + 3) { st.rise = last + 3; st.riseGo = false; } }
    const prog = k; if (k < 1) { if (delay > 0) delay -= dt; else k = Math.min(1, k + dt / dur); }
    // the plate slides out for the plan, and back into the tower once the camera has landed in a room
    const want = st.mode === 'plan' ? 1 : inn && k < .96 && st.inside < .5 ? 1 : 0;
    st.slide = D(st.slide, want, pm ? (inn ? 2.6 : 3.4) : 5); if (Math.abs(st.slide - want) < .001) st.slide = want;
    st.inside = D(st.inside, inn && k > .82 ? 1 : 0, 7); st.wall = D(st.wall, inn ? 1 : .55, inn ? 3 : 5);
    st.bulge = D(st.bulge, st.mode === 'floor' ? 1 : 0, 5); st.glow = D(st.glow, st.mode === 'floor' ? .85 : st.mode === 'done' || st.mode === 'request' ? 1 : 0, 5);
    st.lightNow = D(st.lightNow, st.lights ? 1 : 0, 8);
    plate.group.visible = pm || st.slide > .02; const fl = Math.round(st.floorNow);
    plate.group.position.set(0, (st.floorNow - 1) * FH, st.slide * 31);
    plate.parts.walls.scale.y = st.wall; { const [wx, wz] = wave(st.floorNow); plate.parts.rim.scale.set(wx, 1, wz); } plate.parts.roof.visible = inn && st.inside > .35;
    for (const id in plate.marks) { const m = plate.marks[id], on = id === st.unit, a = pm && !inn ? st.slide : 0; m.veil.material.opacity = on ? 0 : homeOn(id, fl) ? .9 * a : .3 * a; m.veil.material.color.set(night > .5 ? '#1b2a33' : '#efe6d6'); m.veil.visible = !on && a > .02; m.line.visible = on && a > .02; m.line.material.opacity = a; }
    daylight(dt);
    // lamps
    const glow = st.lightNow * clamp(night * 1.1 + st.inside * .12, 0, 1); mats.lamp.emissiveIntensity = glow * 2.2 + (inn ? .15 : 0);
    const spots = inn ? [[3.6, 5.4], [6.4, 9.6], [15, 2.6], [3, 10]].map(p => [st.unit, ...p]) : Object.keys(units).map(u => [u, 7, 5.4]);
    bulbs.forEach((l, i) => { const [x, z] = toXZ(...spots[i]); l.position.set(x, inn ? 1.75 : 4.6, z); l.distance = inn ? 9 : 17; l.intensity = plate.group.visible ? glow * (inn ? 6 : 34) : 0; });
    tower.update({ sel: st.floorNow, bulge: st.bulge, hole: plate.group.visible ? fl : 0, rise: st.rise, night, glowK: st.glow * (st.mode === 'overview' ? 0 : 1) });
    city.mist.forEach(m => { const u = m.userData; if (!reduced) u.a += u.v * dt; m.position.set(Math.cos(u.a) * u.r, u.y, Math.sin(u.a) * u.r); m.material.color.copy(skyU.hor.value).multiplyScalar(lerp(1.1, .8, night)); m.material.opacity = lerp(.42, .25, night) * (1 - st.inside); });
    // fireworks
    fire.visible = st.mode === 'done' && !reduced;
    if (fire.visible) {
      for (const s of shells) { s.t += dt; if (s.t > (s.life || 0) + .3 && Math.random() < .1) burst(s); const f = Math.max(0, 1 - s.t / 2.4) ** 1.3; for (let n = s.i * 300; n < s.i * 300 + 300; n++) { const j = n * 3, g = Math.exp(-1.15 * dt); for (let c = 0; c < 3; c++) { fv[j + c] *= g; fp[j + c] += fv[j + c] * dt; } fv[j + 1] -= 3.4 * dt; const tw = f * (.6 + Math.random() * .6); fc[j] = s.c.r * tw; fc[j + 1] = s.c.g * tw; fc[j + 2] = s.c.b * tw; } }
      fgeo.attributes.position.needsUpdate = fgeo.attributes.color.needsUpdate = true;
    }
    // camera
    target(pose); const e = ease(k), a = from.rel ? plate.group.position : V();
    if (k >= 1) { live.p.copy(pose.p); live.t.copy(pose.t); live.fov = pose.fov; live.ox = pose.ox; live.oy = pose.oy; }
    else { live.p.copy(from.p).add(a).lerp(pose.p, e); live.t.copy(from.t).add(a).lerp(pose.t, e); live.fov = lerp(from.fov, pose.fov, e); live.ox = lerp(from.ox, pose.ox, e); live.oy = lerp(from.oy, pose.oy, e); }
    cam.position.copy(live.p); cam.lookAt(live.t); cam.fov = live.fov; cam.near = st.inside > .1 || inn ? .08 : 2; cam.aspect = w / h;
    cam.setViewOffset(w, h, live.ox * w, live.oy * h, w, h); dome.position.copy(cam.position);
    renderer.render(scene, cam); onFrame(night);
  }

  function resize() { const r = canvas.parentElement.getBoundingClientRect(); w = Math.max(1, r.width); h = Math.max(1, r.height); renderer.setSize(w, h, false); }
  const sizes = new ResizeObserver(resize); sizes.observe(canvas.parentElement); resize(); target(live);

  let on = false, lastT = 0, slow = 0, manual = false;
  function loop(t) { if (!on || manual) return; requestAnimationFrame(loop); const dt = (t - lastT) / 1000 || .016; lastT = t; slow = lerp(slow, dt, .05); if (slow > .034 && dpr > 1) { dpr = Math.max(1, dpr - .25); renderer.setPixelRatio(dpr); resize(); slow = .016; } step(dt); }
  const run = v => { if (v && !on) { on = true; lastT = performance.now(); requestAnimationFrame(loop); } else if (!v) on = false; };

  const ray = new THREE.Raycaster();
  return {
    state: st, run, step, manual(v) { manual = v; },
    go(mode) {
      const was = st.mode; if (mode === was) return;
      begin(mode === 'inside' ? 2.1 : was === 'inside' ? 1.7 : 1.7, was === 'inside' ? .55 : 0); st.mode = mode; st.yaw = st.yawT = st.pitch = st.pitchT = 0;
      if (mode === 'plan' || mode === 'floor') { st.azT = .62; st.elT = 0; const turn = Math.round((st.az - .62) / (2 * Math.PI)) * 2 * Math.PI; st.az -= turn; }
    },
    room(name) { if (rooms[name] && name !== st.room) { begin(1.3); st.room = name; st.yaw = st.yawT = st.pitch = st.pitchT = 0; } },
    unit(id) { if (id !== st.unit) { begin(.9); st.unit = id; } },
    rise() { st.rise = reduced ? last + 3 : first - 1; st.riseGo = true; },
    look(dx, dy) {
      const s = 1 / Math.min(w, 900);
      if (st.mode === 'inside') { st.yawT += dx * s * 2.4; st.pitchT = clamp(st.pitchT + dy * s * 1.6, -.6, .6); }
      else { st.azT -= dx * s * 2.6; if (st.mode === 'plan') st.azT = clamp(st.azT, -.5, 1.8); st.elT = clamp(st.elT + dy * s * 1.4, st.mode === 'plan' ? -.5 : -.08, st.mode === 'plan' ? .5 : .7); }
    },
    heading() { const [ex, ez] = toXZ(st.unit, ...roomView(st.unit, st.room).eye); return [ex, ez]; },
    pick(x, y) { ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), cam); const hits = ray.intersectObjects(Object.values(plate.marks).map(m => m.veil).filter(v => v.visible)); return hits[0]?.object.userData.id; },
    info: () => renderer.info.render,
  };
}
