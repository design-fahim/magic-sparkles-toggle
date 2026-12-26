(() => {
'use strict';

const $ = id => document.getElementById(id);
const root = document.documentElement;
const btn = $('toggle'), water = $('water'), glassCv = $('glass'), starsCv = $('stars');
const icon = $('icon'), ghostOff = $('ghostOff'), ghostOn = $('ghostOn');
const main = $('main'), cover = $('cover'), coverA = $('coverA'), coverB = $('coverB');
const [, smallA, smallB] = document.querySelectorAll('#icon > g > g');
const cssKnob = document.querySelector('.css-knob');
const theme = document.querySelector('meta[name=theme-color]');
const rm = matchMedia('(prefers-reduced-motion: reduce)');

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mixRGB = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));

/* ───────── The one state variable ─────────
   p = 0 quiet, p = 1 magic. Knob position, stretch, eclipse, water, rim light
   and stars are all pure functions of p. */
let p = 0, target = 0;
let move = null;           // running transition
const DURATION = 1.9;      // seconds

/* Minimum-jerk curve from (p0, v0) to a standstill at the target. From rest it is a
   symmetric slow-in / slow-out; if interrupted, it keeps the current speed. */
function startMove(to, now) {
  let v0 = 0;
  if (move) v0 = sampleMove(now).v;
  const T = rm.matches ? .5 : DURATION;
  move = { from: p, to, v0: v0 * T, t0: now, T, glide: .6 };
}
const sampleMove = now => sampleCurve(move, now);
function sampleCurve(m, now) {
  const s = clamp((now - m.t0) / m.T), d = m.to - m.from, v = m.v0;
  const a = 10 * d - 6 * v, b = -15 * d + 8 * v, c = 6 * d - 3 * v;
  // glide leans the curve toward a cubic: same ends, less rush through the middle
  const g = m.glide || 0, e = 3 * d - 2 * v, f = v - 2 * d;
  return {
    x: m.from + v * s + lerp(s * s * s * (a + s * (b + s * c)), s * s * (e + s * f), g),
    v: (v + lerp(s * s * (3 * a + s * (4 * b + s * 5 * c)), s * (2 * e + s * 3 * f), g)) / m.T,
    done: s >= 1
  };
}

/* Hover: the knob is gently squeezed left-right, a little narrower, then a little wider, like
   something soft held between two fingers. p is untouched, so icon, colours and stars stay asleep.
   `lean` is how present the hover is (0..1); `breath` is where the squeeze is in its cycle. */
let lean = 0, leanMove = null, breath = 0, inside = false;
function leanTo(to, now, T) {
  let v0 = 0;
  if (leanMove) v0 = sampleCurve(leanMove, now).v;
  if (to === lean && !v0) { leanMove = null; return; }
  leanMove = { from: lean, to, v0: v0 * T, t0: now, T };
}

/* ───────── Layout ───────── */
let W = 0, H = 0, dpr = 1, tw = 0, th = 0;
/* Resolution. At rest everything is drawn once at full quality. While something moves ("live") the
   water is painted small and scaled up, and only the glass stays sharp. If the machine is still too
   busy, live steps down a tier; full quality returns as soon as everything has settled. */
const FULL = 1.5;
const TIERS = [                              // pixel budgets while live
  { water: 1.3e6, wmin: .75, glass: 6.5e5, gmin: 1.2, field: .78 },
  { water: 9e5, wmin: .65, glass: 4.8e5, gmin: 1, field: .68 },
  { water: 6e5, wmin: .55, glass: 3.6e5, gmin: .9, field: .58 }
];
let live = false, tier = 0, late = 0, seen = 0, keep = 0, eased = false, gw = 0, gh = 0;
function setRes(on, t) {
  live = on; tier = t; late = seen = 0; dirty = wet = true;
  const T = TIERS[t], full = Math.min(devicePixelRatio || 1, FULL);
  const fit = (px, min, w, h) => on && gl ? Math.min(full, Math.max(min, Math.sqrt(px / (w * h)))) : full;
  dpr = fit(T.glass, T.gmin, gw, gh);
  const wd = fit(T.water, T.wmin, W, H);
  const size = (cv, w, h) => { w = Math.round(w); h = Math.round(h); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
  if (gl) { size(water, W * wd, H * wd); size(glassCv, gw * dpr, gh * dpr); sizeField(on ? T.field : 1); }
  else size(starsCv, W * dpr, H * dpr);
}
function pace(gap) {                         // gap: seconds since the previous frame
  if (!live || gap > .25) return;            // a pause, not a slow frame
  seen++; if (gap > .021) late++;
  if (seen >= 10) { if (late >= 4 && tier < TIERS.length - 1) { setRes(true, tier + 1); eased = true; } late = seen = 0; }
}
/* The next move starts where the last one ran well, and tries one step finer if it had room */
function settleRes() { keep = eased ? tier : Math.max(0, tier - 1); eased = false; setRes(false, 0); }
function goLive() { if (!live) setRes(true, keep); }
function layout() {
  W = innerWidth; H = innerHeight;
  const share = lerp(.76, .56, step(420, 1100, W));
  tw = Math.min(W * share, H * 1.12, 1180);
  th = tw / 2.5;
  root.style.setProperty('--w', tw + 'px');
  root.style.setProperty('--h', th + 'px');
  // the glass has its own small canvas, on whole even pixels so it stays as crisp as before
  const gx = Math.max(0, Math.floor(((W - tw) / 2 - 4) / 2) * 2), gy = Math.max(0, Math.floor(((H - th) / 2 - 4) / 2) * 2);
  gw = W - 2 * gx; gh = H - 2 * gy;
  Object.assign(glassCv.style, { left: gx + 'px', top: gy + 'px', width: gw + 'px', height: gh + 'px' });
  setRes(live, tier);
  const inset = th / 2 + tw * .04;
  ghostOff.style.transform = `translate3d(${inset}px,0,0)`;
  ghostOn.style.transform = `translate3d(${tw - inset}px,0,0)`;
  seedAmbient();
  dirty = true;
}

/* One gesture: the leading edge reaches out, the trailing edge follows, and the body is squeezed
   thinner by exactly as much as it is drawn longer. The knob is a true capsule, concentric with the
   track: whatever gap the squeeze opens above and below, the resting end keeps the same gap too. */
function knob(p) {
  const w = tw * .5, h = th * .88, inset = (th - h) / 2, travel = tw - 2 * inset - w;
  let alpha = 1, q = p;
  if (rm.matches) { q = p < .5 ? 0 : 1; alpha = step(0, .9, Math.abs(2 * p - 1)); }
  const squeeze = -Math.sin(breath * 2 * Math.PI / 3.4) * .055 * lean * w;
  let right = -tw / 2 + inset + w + travel * (1 - Math.pow(1 - q, 1.75)) + squeeze * (1 - q);
  let left = -tw / 2 + inset + travel * Math.pow(q, 1.75) - squeeze * q;
  const b = h / 2 * Math.pow((right - left) / w, -.42), gap = h / 2 - b;
  left += gap * (1 - q) * (1 - q); right -= gap * q * q;
  return { x: (left + right) / 2, a: (right - left) / 2, b, alpha, q };
}

/* ───────── Drops ─────────
   A click lets a drop fall at that exact point, with a smaller rebound a moment later.
   Each has its own seed, so no two ripples ever break the same way. */
const MAX_DROPS = 6;
let drops = [];
let flow = 0, speed = 0;                 // slow drift of the resting water
let dye = { x: 0, y: 0, far: 1, dir: 0 };  // where the colour is spreading from

function farthest(x, y) { return Math.hypot(W / 2 + Math.abs(x), H / 2 + Math.abs(y)); }
function fall(x, y, now, fresh) {
  const lam = clamp(Math.sqrt(W * H) * .074, 40, 112);
  drops.push({ x, y, t0: now, lam, amp: 1, seed: rnd(0, 60), far: farthest(x, y) },
             { x, y, t0: now + .30, lam: lam * rnd(.62, .74), amp: .34, seed: rnd(0, 60), far: farthest(x, y) });
  drops = drops.slice(-MAX_DROPS);
  // mid-switch the colour keeps its own origin and simply turns back: no cut
  if (fresh) dye = { x, y, far: farthest(x, y), dir: target ? 1 : -1 };
}
function dropState(d, now) {
  const age = now - d.t0;
  if (age <= 0) return { R: 0, amp: 0 };
  return {
    R: d.far * 1.12 * Math.pow(age / DURATION, .82),
    amp: d.amp * step(0, .12, age) * (1 - step(DURATION * .75, DURATION * 1.75, age)) * (.86 + .55 * Math.exp(-age * 2.2))
  };
}
/* The glass turns as one piece, just ahead of the water around it */
function glassP() {
  if (!dye.dir) return p;
  const f = step(.1, 1, (dye.dir > 0 ? p : 1 - p) * 1.5);
  return dye.dir > 0 ? f : 1 - f;
}

/* ───────── Water + liquid glass (WebGL) ─────────
   The glass is a small canvas of its own, always on top, so no ripple is ever drawn over it.
   The water behind it has two ways to be drawn, with the same maths:
   at rest  field (soft height and light, small buffer), then surface (full resolution), once
   live     paint (both of those in the small buffer), then one plain texture read per pixel
   Stars are small sprites in a single draw. */
const COMMON = `
precision highp float;
uniform vec2 uView;            // css px
uniform vec2 uTrack;           // half size, css px
float sdCapsule(vec2 p, vec2 h){ p.x=max(abs(p.x)-(h.x-h.y),0.); return length(p)-h.y; }
vec3 ramp(float l, vec3 a, vec3 b, vec3 c, vec3 d){
  vec3 k=mix(a,b,smoothstep(0.,.42,l));
  k=mix(k,c,smoothstep(.34,.82,l));
  return mix(k,d,smoothstep(.8,1.5,l));
}
vec3 tone(vec2 l, float g){
  vec3 off=ramp(l.x,vec3(.470,.605,.775),vec3(.675,.790,.905),vec3(.862,.925,.982),vec3(.960,.990,1.));
  vec3 on =ramp(l.y,vec3(.010,.026,.070),vec3(.030,.086,.215),vec3(.125,.310,.640),vec3(.46,.70,1.));
  return mix(off,on,g);
}
float hash2(vec2 v){ vec3 q=fract(vec3(v.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 grade(vec3 col, vec2 c, float g){
  // keep the halfway tones blue instead of slate
  float mid=4.*g*(1.-g), y0=dot(col,vec3(.3,.5,.2));
  col=mix(col,mix(vec3(y0),col,1.4)*vec3(.86,.97,1.14),mid);
  // quiet vignette
  vec2 v=c/uView;
  return col*(1.-dot(v,v)*mix(.10,.5,g));
}
float grain(vec2 at, float g){ return (hash2(at)-.5)*mix(.014,.010,g); }
// the water's colour, with the toggle's shadow on it
vec3 shade(vec2 l, float g, vec2 c, float dt){
  float th=uTrack.y*2.;
  vec3 col=tone(l,g);
  float ds=max(sdCapsule(c+vec2(0.,th*.13),uTrack-th*.03),0.);
  float sh=exp(-ds*ds/(th*th*.045));
  float ct=exp(-max(dt,0.)/(th*.035));
  col*=mix(vec3(1.),mix(vec3(.50,.61,.76),vec3(.12,.16,.26),g),sh*.52);
  col*=1.-ct*mix(.13,.3,g);
  return grade(col,c,g);
}
`;
const FIELD = COMMON + `
uniform vec2 uRes; uniform float uP;
uniform vec4 uDye;             // origin, reach, direction of the colour change
uniform float uFlow, uStir, uCount;
uniform vec4 uDrop[6];         // origin, front radius, strength
uniform vec2 uSeed[6];         // seed, wavelength
float gE;                      // how strongly a drop's wave is passing here
/* Resting water: uneven rings around the toggle, drifting only while something stirs them. */
float spread(vec2 pos, float th, float sc){                 // distance travelled by a ripple
  float x=max(sdCapsule(pos,uTrack),0.)/th;
  float o=max(length(pos*vec2(.60,1.))/th-.62,0.);         // the outline relaxes to an ellipse
  x=mix(x,o,.78*smoothstep(0.,1.1,x));
  vec2 q=pos/sc;
  return x+(.085*sin(q.x*1.9+q.y*1.2+.8+uFlow*.9)+.060*sin(q.y*3.1-q.x*2.3+2.-uFlow*.7)+.022*sin(q.x*6.1+q.y*4.3))*smoothstep(0.,.7,x);
}
/* Rings from the fallen drops. at = where on the surface we really are (never the lens-bent point),
   so the source stays exactly under the pointer. Returns slope, and crest light in z. */
vec3 ripples(vec2 at){
  vec3 o=vec3(0.); gE=0.;
  for(int i=0;i<6;i++){
    if(float(i)>=uCount) break;
    vec4 D=uDrop[i]; float sd=uSeed[i].x, lam=uSeed[i].y;
    {
      vec2 v=at-D.xy; float r=length(v); vec2 q=v/(lam*2.6+r*.42);                 // bends widen as the ring grows
      float wob=.52*sin(q.x*1.30+q.y*.90+sd)+.36*sin(q.y*1.90-q.x*1.40+sd*2.3)+.12*sin(q.x*3.10+q.y*2.50+sd*.7);
      float b=(D.z-r-(lam*.55+r*.10)*wob*smoothstep(0.,lam*3.,r))/lam;        // wavelengths behind the front
      if(b>-.6){
        float ph=6.2832*(b+.30*sin(b*1.13+sd*3.+wob*.8)+.16*sin(b*2.3+sd));     // spacing never repeats
        float una=.58+.42*sin(q.x*1.10-q.y*1.70+b*.55+sd*4.);
        float body=smoothstep(-.6,.5,b)*exp(-max(b,0.)*.16)*D.w;
        gE=max(gE,body);
        float env=smoothstep(-.35,.75,b)*exp(-max(b,0.)*.27)*una*D.w;
        o.xy-=v/max(r,1.)*cos(ph)*exp(sin(ph)-1.)*env*smoothstep(0.,lam*.18,r);
        o.z+=exp(sin(ph)*1.7-1.7)*env;
      }
    }
  }
  return o;
}
vec2 water(vec2 pos, vec3 rip){
  float th=uTrack.y*2., sc=sqrt(uView.x*uView.y)*.5;
  vec2 q=pos/sc;
  // long, slow swell: several headings so nothing lines up
  vec2 s=vec2(0.); float a;
  a=dot(q,vec2( 1.10, 1.70))+ .6-uFlow*1.1; s+=vec2( 1.10, 1.70)*.050*cos(a);
  a=dot(q,vec2(-2.30, 1.35))+2.1+uFlow*.8; s+=vec2(-2.30, 1.35)*.026*cos(a+.7*sin(q.y*1.6));
  a=dot(q,vec2( 3.10, 2.60))+4.4-uFlow*1.4; s+=vec2( 3.10, 2.60)*.012*cos(a+.9*sin(q.x*1.3));
  // capsule ripples
  float x=spread(pos,th,sc), h=th*.012;
  vec2 n=vec2(spread(pos+vec2(h,0.),th,sc)-x,spread(pos+vec2(0.,h),th,sc)-x)/.012;
  float ph=6.2832*(4.7*x/(1.+.20*x)-uFlow)+.9;
  // each ring is uneven along its length, as real ones are
  float una=.62+.38*sin(q.x*2.7-q.y*1.9+x*1.7+.6-uFlow*.8);
  float amp=smoothstep(.03,.42,x)*exp(-x*.50)*una*(1.-.4*uStir)*(1.-.88*min(gE*1.3,1.));   // the new wave overrides the old ones
  float ring=cos(ph)*exp(sin(ph)-1.);
  s+=n*ring*amp*.66;
  // a finer train riding on the first
  float ph2=6.2832*(12.5*x/(1.+.42*x)-uFlow*1.6)+q.x*1.4;
  s+=n*cos(ph2)*amp*.075*(.5+.5*sin(q.x*1.7+q.y*2.6+1.2));

  s+=rip.xy*.78;

  const vec2 L=vec2(-.42,.907);
  float k=dot(s,L), side=dot(s,vec2(L.y,-L.x));
  // a tall window of light, mirrored where the surface tilts to meet it
  float g1=smoothstep(.045,.045+.19,k)*exp(-side*side*5.);
  float g2=smoothstep(.10,.10+.20,-k)*.42;               // the dimmer sky behind it
  g1=g1*.45+g1*g1*g1*.50;
  float glint=exp(-pow((k-.36)/.045,2.))*exp(-side*side*7.);
  // light pooled on the floor beneath each crest
  float pool=exp(sin(ph-1.1)*1.6-1.6)*amp;

  vec2 v=pos/uView;                                    // -.5 .. .5
  float lo=.55+v.y*.30-v.x*.10+k*.80+(g1*.62-g2*.62)+glint*.45+pool*.08+rip.z*.24;
  float fall=exp(-x*.70);                                  // at night the toggle is the lamp
  float ln=.13+v.y*.10+fall*.27+k*(.22+.35*fall)+(g1*.98+g2*.30)*(.17+.80*fall)+glint*(.10+.75*fall)+pool*.20*fall+rip.z*(.30+.12*fall);
  return vec2(lo,ln);
}

void main(){
  vec2 c=(gl_FragCoord.xy/uRes-.5)*uView;                  // css px, origin centre, y up
  float dt=sdCapsule(c,uTrack), th=uTrack.y*2.;
  if(dt<-6.){ gl_FragColor=vec4(0.); return; }             // hidden under the toggle
  float g=uP;
  if(uDye.w!=0.){                                          // colour rides outward with the ripple
    vec2 v=c-uDye.xy, q=v/uDye.z; float rr=length(q);
    rr+=.075*rr*(sin(q.x*7.1+q.y*4.3+uDye.x*.05)+sin(q.y*9.7-q.x*5.9+uDye.y*.07));
    float d=uDye.w>0.?uP:1.-uP, t=clamp((d*1.85-clamp(rr,0.,1.))/.85,0.,1.);
    t=t*t*(3.-2.*t); g=uDye.w>0.?t:1.-t;
  }
  // the wave comes out from under the toggle's edge
  vec3 rip=ripples(c)*smoothstep(-2.,th*.07,dt);
  vec2 l=clamp(water(c,rip),0.,1.6);
#ifdef PAINT
  gl_FragColor=vec4(shade(l,g,c,dt),g);
#else
  gl_FragColor=vec4(l/1.6,g,1.);
#endif
}`;
const SURFACE = COMMON + `
uniform vec2 uRes; uniform sampler2D uField;
void main(){
  vec2 uv=gl_FragCoord.xy/uRes, c=(uv-.5)*uView;
  float dt=sdCapsule(c,uTrack);
  if(dt<-3.){ gl_FragColor=vec4(0.,0.,0.,1.); return; }
  vec3 f=texture2D(uField,uv).rgb;
  gl_FragColor=vec4(shade(f.xy*1.6,f.z,c,dt)+grain(gl_FragCoord.xy,f.z),1.);
}`;
const COPY = COMMON + `
uniform vec2 uRes; uniform sampler2D uFrom; uniform float uGrain;
void main(){ vec4 t=texture2D(uFrom,gl_FragCoord.xy/uRes); gl_FragColor=vec4(t.rgb+grain(gl_FragCoord.xy,t.a)*uGrain,1.); }`;
const GLASS = COMMON + `
varying vec2 vC;               // css px, origin centre, y up
uniform vec2 uAt;              // where this canvas sits, so the grain lines up
uniform float uDpr, uKa, uG, uFlow;
uniform vec3 uKnob;            // x, half width, half height
vec2 capN(vec2 p, vec2 h){ vec2 q=vec2(sign(p.x)*max(abs(p.x)-(h.x-h.y),0.),p.y); return q/max(length(q),1e-3); }
vec3 sdKnob(vec2 p, vec2 h){ return vec3(capN(p,h),sdCapsule(p,h)); }   // xy = normal, z = distance
/* What the glass sees: only the long slow swell. Rings stay outside, so it reads clean. */
vec3 still(vec2 pos){
  vec2 q=pos/(sqrt(uView.x*uView.y)*.5), s; float a;
  a=dot(q,vec2( 1.10, 1.70))+ .6-uFlow*1.1; s =vec2( 1.10, 1.70)*.050*cos(a);
  a=dot(q,vec2(-2.30, 1.35))+2.1+uFlow*.8; s+=vec2(-2.30, 1.35)*.026*cos(a+.7*sin(q.y*1.6));
  a=dot(q,vec2( 3.10, 2.60))+4.4-uFlow*1.4; s+=vec2( 3.10, 2.60)*.012*cos(a+.9*sin(q.x*1.3));
  float k=dot(s,vec2(-.42,.907)); vec2 v=pos/uView;
  float g1=smoothstep(.045,.37,k), g2=smoothstep(.10,.44,-k)*.42; g1=g1*.45+g1*g1*g1*.50;
  float fall=exp(-max(sdCapsule(pos,uTrack),0.)/(uTrack.y*2.)*.7);
  return tone(vec2(.55+v.y*.30-v.x*.10+k*.80+(g1-g2)*.434,
                   .13+v.y*.10+fall*.27+k*(.22+.35*fall)+(g1*.98+g2*.30)*(.17+.80*fall)*.7),uG);
}
void main(){
  vec2 c=vC;
  float th=uTrack.y*2., aa=.75/uDpr, dt=sdCapsule(c,uTrack);
  vec2 kc=c-vec2(uKnob.x,0.);
  vec3 kn=sdKnob(kc,uKnob.yz); float dk=kn.z;
  const vec2 L=vec2(-.42,.907);                            // key light, upper left
  vec3 col=vec3(0.);

  if(dk>-1.5){                                   // the tray
    vec2 n=capN(c,uTrack);
    float bev=th*.17, e=clamp(1.+dt/bev,0.,1.);
    vec2 q=c*1.42+n*e*e*e*th*.34;                          // a lens gathers the water around it
    vec3 g=still(q);
    float lum=dot(g,vec3(.3,.5,.2));
    g=mix(vec3(lum),g,1.18);
    g=mix(g,mix(vec3(.80,.87,.945),vec3(.030,.078,.185),uG),mix(.30,.34,uG));
    // inner shadow: the tray is recessed, so its upper lip shades it
    float up=clamp(c.y/uTrack.y,-1.,1.);
    float ish=exp(dt/(th*.085))*(.55+.45*up)+.5*exp(dt/(th*.26))*(.5+.5*up);
    g*=1.-ish*mix(vec3(.40,.31,.21),vec3(.62,.58,.50),uG);
    // light collecting along the lower lip
    g+=exp(dt/(th*.05))*max(-up,0.)*mix(vec3(.17),vec3(.07,.15,.32),uG);
    // knob shadow
    vec3 ks=sdKnob(kc+vec2(0.,th*.075),uKnob.yz);
    float s1=exp(-max(ks.z,0.)/(th*.085)), s2=exp(-max(dk,0.)/(th*.022));
    g*=1.-(s1*mix(vec3(.46,.38,.27),vec3(.74),uG)+s2*.16)*uKa;
    // thin rim light
    float rim=exp(-pow((dt+1.1)/1.0,2.));
    float a=dot(n,L); float ang=.34+.66*pow(abs(a),1.6);
    g=mix(g,mix(vec3(1.),vec3(.62,.80,1.),uG),rim*ang*mix(.95,.8,uG));
    float rim2=exp(-pow((dt+th*.026)/(th*.011),2.));
    g+=rim2*pow(max(-a,0.),2.)*mix(vec3(.16),vec3(.06,.14,.30),uG);
    col=g;
  }

  if(dk<1.5){                                              // the lens
    vec2 n=kn.xy; vec2 kh=uKnob.yz;
    float bev=th*.20, e=clamp(1.+dk/bev,0.,1.);
    float dome=clamp(-dk/kh.y,0.,1.);
    vec2 q=vec2(uKnob.x,0.)+kc*1.30+n*e*e*e*th*.30;
    vec3 g=still(q);
    float lum=dot(g,vec3(.3,.5,.2));
    g=mix(vec3(lum),g,1.22);
    float y=kc.y/kh.y;
    vec3 hi=mix(vec3(.945,.972,1.),vec3(.12,.245,.50),uG);
    vec3 lo=mix(vec3(.74,.82,.905),vec3(.018,.050,.130),uG);
    g=mix(g,mix(lo,hi,smoothstep(-1.,1.,y)),mix(.46,.50,uG));
    // calm centre so the icon always reads
    g=mix(g,mix(vec3(.875,.92,.965),vec3(.030,.078,.185),uG),smoothstep(0.,.75,dome)*.42);
    // edge thickness
    g*=1.-e*e*mix(vec3(.22,.165,.10),vec3(.50,.42,.28),uG);
    float a=dot(n,L);
    // soft sheen under the top edge
    vec2 sp=vec2(kc.x/(kh.x*.80),(kc.y-kh.y*.60)/(kh.y*.30));
    float sheen=exp(-dot(sp*sp,sp*sp)*1.1);
    g+=sheen*mix(vec3(.13),vec3(.075,.13,.23),uG);
    // caustic gathered at the far edge
    g+=pow(e,2.6)*pow(max(-a,0.),1.5)*mix(vec3(.24,.27,.30),vec3(.10,.27,.62),uG);
    g+=pow(e,5.)*pow(max(a,0.),1.5)*mix(vec3(.30),vec3(.22,.40,.72),uG);
    // specular rim
    float rim=exp(-pow((dk+1.5)/1.25,2.));
    float ang=.30+.70*pow(abs(a),1.35);
    g=mix(g,mix(vec3(1.),vec3(.80,.91,1.),uG),rim*ang);
    float halo=exp(-pow((dk+th*.022)/(th*.016),2.));
    g+=halo*pow(abs(a),2.5)*mix(vec3(.15),vec3(.13,.24,.44),uG);
    col=mix(col,g,(1.-smoothstep(-aa,aa,dk))*uKa);
  }

  col=grade(col,c,uG)+grain(gl_FragCoord.xy+uAt,uG);

  float al=1.-smoothstep(-aa,aa,dt);
  gl_FragColor=vec4(col*al,al);
}`;
/* The sparkle: a filled body, eclipsed by a round shadow that slides away; its outline stays whole */
const ICON = `
precision highp float;
varying vec2 vU;               // icon units, y down
uniform float uDpr, uQ, uUnit;
uniform vec4 uIcon;            // colour, opacity
uniform vec4 uEcl;             // eclipse travel: main, small, smaller; glow
uniform vec2 uSmall;           // opacity of the two companions
uniform sampler2D uGlyph;      // r outline, g body, b both, a glow
vec4 glyph(vec2 p){ return texture2D(uGlyph,p/36.+.5)*step(max(abs(p.x),abs(p.y)),17.8); }
void main(){
  vec2 u=vU;
  float aa=.75/uDpr, w=aa/uUnit, an=1.5707963*uQ, cs=cos(an), sn=sin(an);
  vec2 m=u-vec2(-2.4,1.6)*uQ;
  vec4 t=glyph(vec2(m.x*cs+m.y*sn,-m.x*sn+m.y*cs));
  float cov=max(t.r,t.g*smoothstep(-w,w,length(m-vec2(17.5,-17.5)*uEcl.x)-13.5)), glow=t.a;
  m=(u-vec2(10.6,-9.6))/.36; t=glyph(m); w=aa/uUnit/.36;
  cov=max(cov,t.b*uSmall.x*smoothstep(-w,w,length(m-vec2(31.*uEcl.y,0.))-17.)); glow=max(glow,t.a*uSmall.x*.8);
  m=(u-vec2(9.4,11.4))/.24; t=glyph(m); w=aa/uUnit/.24;
  cov=max(cov,t.b*uSmall.y*smoothstep(-w,w,length(m-vec2(31.*uEcl.z,0.))-17.)); glow=max(glow,t.a*uSmall.y*.7);
  glow*=uEcl.w*uIcon.a; cov*=uIcon.a;
  gl_FragColor=vec4(vec3(.47,.706,1.)*glow*(1.-cov)+uIcon.rgb*cov,1.-(1.-glow)*(1.-cov));
}`;
const SPRITE = `
precision mediump float; varying vec3 vT; uniform sampler2D uAtlas;
void main(){ gl_FragColor=vec4(texture2D(uAtlas,vT.xy).rgb*vT.z,0.); }`;
const VS_FULL = 'attribute vec4 a;void main(){gl_Position=vec4(a.xy,0.,1.);}';
const VS_GLASS = 'attribute vec4 a;uniform vec2 uSize,uTrack;varying vec2 vC;void main(){vC=a.xy*(uTrack+3.);gl_Position=vec4(vC*2./uSize,0.,1.);}';
const VS_ICON = 'attribute vec4 a;uniform vec2 uSize;uniform float uX,uUnit;varying vec2 vU;void main(){vU=a.xy*22.;gl_Position=vec4((vec2(uX,0.)+vec2(vU.x,-vU.y)*uUnit)*2./uSize,0.,1.);}';
const VS_SPRITE = 'attribute vec4 a;attribute float b;varying vec3 vT;void main(){vT=vec3(a.zw,b);gl_Position=vec4(a.xy,0.,1.);}';

let gl = null, gl2 = null, G = null, G2 = null;    // water, glass
function program(gl, vert, frag) {
  const pr = gl.createProgram(), u = {};
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(pr, s);
  }
  gl.bindAttribLocation(pr, 0, 'a'); gl.bindAttribLocation(pr, 1, 'b');
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  for (let i = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i--;) {
    const n = gl.getActiveUniform(pr, i).name.replace('[0]', '');
    u[n] = gl.getUniformLocation(pr, n);
  }
  return { pr, u };
}
function texture(gl, unit, mips) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return t;
}
/* The sparkle, drawn once: outline, body, both, and a soft glow, one per colour channel */
function glyphPixels() {
  const S = 512, out = new Uint8Array(S * S * 4);
  const path = new Path2D('M0-11C1.3-3.6 3.6-1.3 11 0 3.6 1.3 1.3 3.6 0 11-1.3 3.6-3.6 1.3-11 0-3.6-1.3-1.3-3.6 0-11Z');
  for (let ch = 0; ch < 4; ch++) {
    const c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d', { willReadFrequently: true }), k = S / 36;
    if (ch === 3) { x.shadowColor = '#000'; x.shadowBlur = 4.2 * k; x.shadowOffsetX = 2 * S; }
    x.setTransform(k, 0, 0, k, S / 2 - (ch === 3 ? 2 * S : 0), S / 2);
    x.lineWidth = 1.5; x.lineJoin = 'round';
    if (ch) x.fill(path);
    if (ch !== 1) x.stroke(path);
    const d = x.getImageData(0, 0, S, S).data;
    for (let i = 3; i < d.length; i += 4) out[i - 3 + ch] = d[i];
  }
  return [S, out];
}
const OPTS = { antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
function quad(gl) {
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return b;
}
function initWater() {
  G = { field: program(gl, VS_FULL, FIELD), paint: program(gl, VS_FULL, '#define PAINT\n' + FIELD), surface: program(gl, VS_FULL, SURFACE), copy: program(gl, VS_FULL, COPY), sprite: program(gl, VS_SPRITE, SPRITE) };
  G.quad = quad(gl); G.stars = gl.createBuffer();
  G.fieldTex = texture(gl, 0); G.fbo = gl.createFramebuffer();
  texture(gl, 2, true);
  const at = document.createElement('canvas'); at.width = 1024; at.height = 512;
  const x = at.getContext('2d');
  sprites.forEach((s, i) => { x.drawImage(s.star, i * 256, 0, 256, 256); x.drawImage(s.dot, i * 256, 256, 256, 256); });
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, at); gl.generateMipmap(gl.TEXTURE_2D);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  G.restTex = texture(gl, 3); G.restFbo = gl.createFramebuffer(); G.restSize = '';
  gl.useProgram(G.sprite.pr); gl.uniform1i(G.sprite.u.uAtlas, 2);
}
function initGlass() {
  const gl = gl2;
  G2 = { glass: program(gl, VS_GLASS, GLASS), icon: program(gl, VS_ICON, ICON) };
  quad(gl);
  texture(gl, 1, true);
  const [S, px] = glyphPixels();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
  gl.useProgram(G2.icon.pr); gl.uniform1i(G2.icon.u.uGlyph, 1);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}
function initGL() {
  gl = water.getContext('webgl', { ...OPTS, alpha: false });
  gl2 = gl && glassCv.getContext('webgl', { ...OPTS, alpha: true });
  if (!gl2) return false;
  try { initWater(); initGlass(); return true; } catch (e) { console.error(e); return false; }
}
let fw = 0, fh = 0, fresh = true;
function sizeField(share) {
  // about 0.4 megapixels whatever the screen: ripples stay fine on phones, light on big displays
  const k = clamp(Math.sqrt(4.2e5 / (W * H)), .5, 1.3) * share, w = Math.round(W * k), h = Math.round(H * k);
  if (w === fw && h === fh && !fresh) return;
  fw = w; fh = h; fresh = false;
  target2D(0, G.fieldTex, G.fbo, fw, fh);
}
function target2D(unit, tex, fbo, w, h) {
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
}
for (const [cv, again] of [[water, () => { fresh = true; initWater(); }], [glassCv, initGlass]]) {
  cv.addEventListener('webglcontextlost', e => e.preventDefault());
  cv.addEventListener('webglcontextrestored', () => { again(); layout(); wake(); });
}

const dropData = new Float32Array(MAX_DROPS * 4), seedData = new Float32Array(MAX_DROPS * 2).fill(1);
function pass(g, on = gl) {
  const gl = on;
  gl.useProgram(g.pr);
  gl.uniform2f(g.u.uView, W, H); gl.uniform2f(g.u.uTrack, tw / 2, th / 2);
  gl.uniform1f(g.u.uFlow || null, flow);
  return g.u;
}
function drawField(g) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo); gl.viewport(0, 0, fw, fh);
  gl.clear(gl.COLOR_BUFFER_BIT);           // spares the GPU reloading last frame
  const u = pass(g);
  gl.uniform2f(u.uRes, fw, fh); gl.uniform1f(u.uP, p);
  gl.uniform4f(u.uDye, dye.x, dye.y, dye.far, dye.dir);
  let stir = 0, i = 0;
  for (const d of drops) {                 // only rings that can be seen cost anything
    const s = dropState(d, clock);
    if (s.amp < .008) continue;
    dropData.set([d.x, d.y, s.R, s.amp], i * 4); seedData.set([d.seed, d.lam], i++ * 2);
    stir = Math.max(stir, s.amp);
  }
  gl.uniform1f(u.uStir, Math.min(stir, 1)); gl.uniform1f(u.uCount, i);
  gl.uniform4fv(u.uDrop, dropData); gl.uniform2fv(u.uSeed, seedData);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function copy(unit, grain) {
  const u = pass(G.copy);
  gl.uniform2f(u.uRes, water.width, water.height); gl.uniform1i(u.uFrom, unit); gl.uniform1f(u.uGrain, grain);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function drawWater(now) {
  const w = water.width, h = water.height, stars = p > 0 || burst.length > 0;
  const screen = fbo => { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT); };
  gl.disable(gl.BLEND);
  if (live) {
    if (wet) drawField(G.paint);
    screen(null); copy(0, 1);
  } else {
    if (wet) {
      drawField(G.field);
      // with stars twinkling on top, still water is drawn once and kept
      if (stars && G.restSize !== w + 'x' + h) { target2D(3, G.restTex, G.restFbo, w, h); G.restSize = w + 'x' + h; }
      screen(stars ? G.restFbo : null);
      const u = pass(G.surface);
      gl.uniform2f(u.uRes, w, h); gl.uniform1i(u.uField, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (stars) { screen(null); copy(3, 0); }
  }

  wet = false;
  quads = 0; if (stars) drawStars(now);
  if (!quads) return;
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(G.sprite.pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.stars);
  gl.bufferData(gl.ARRAY_BUFFER, verts.subarray(0, quads * 30), gl.DYNAMIC_DRAW);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
  gl.drawArrays(gl.TRIANGLES, 0, quads * 6);
  gl.disableVertexAttribArray(1);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.quad); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
}
function drawGlass(k) {
  const gl = gl2, q = k.q, g = glassP();
  gl.viewport(0, 0, glassCv.width, glassCv.height); gl.clear(gl.COLOR_BUFFER_BIT);
  let u = pass(G2.glass, gl);
  gl.uniform2f(u.uSize, gw, gh); gl.uniform2f(u.uAt, (W - gw) / 2 * dpr, (H - gh) / 2 * dpr);
  gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uKa, k.alpha); gl.uniform1f(u.uG, g);
  gl.uniform3f(u.uKnob, k.x, k.a, k.b);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  u = G2.icon.u; gl.useProgram(G2.icon.pr);
  gl.uniform2f(u.uSize, gw, gh); gl.uniform1f(u.uX, k.x);
  gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uQ, q); gl.uniform1f(u.uUnit, th * .64 / 40);
  const a = step(.38, .96, q), b = step(.50, 1, q);
  gl.uniform4f(u.uEcl, step(.06, .94, q), a, b, .75 * q);
  gl.uniform2f(u.uSmall, step(.12, .5, a), step(.12, .5, b));
  const [cr, cg, cb] = mixRGB([62, 92, 130], [240, 247, 255], step(.05, .38, g));
  gl.uniform4f(u.uIcon, cr / 255, cg / 255, cb / 255, lerp(.78, 1, q) * k.alpha);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

/* ───────── Icon eclipse ───────── */
function drawIcon(k) {
  const fade = (el, v) => { v = v.toFixed(3); if (el.v !== v) el.style.opacity = el.v = v; };
  fade(ghostOff, .26 * step(.76, 1, p));
  fade(ghostOn, .24 * (1 - step(0, .24, p)));
  const night = p > .5; if (night !== theme.night) { theme.night = night; theme.content = night ? '#061026' : '#b9cade'; }
  if (gl) return;

  // no WebGL: the same eclipse with SVG masks
  const q = k.q, c = step(.06, .94, q), a = step(.38, .96, q), b = step(.50, 1, q);
  icon.style.transform = `translate3d(${tw / 2 + k.x}px,0,0)`;
  icon.style.opacity = lerp(.78, 1, q) * k.alpha;
  icon.style.color = `rgb(${mixRGB([62, 92, 130], [240, 247, 255], step(.05, .38, glassP()))})`;
  main.setAttribute('transform', `translate(${-2.4 * q} ${1.6 * q}) rotate(${90 * q})`);
  cover.setAttribute('transform', `rotate(${-90 * q}) translate(${17.5 * c} ${-17.5 * c})`);
  coverA.setAttribute('transform', `translate(${31 * a} 0)`);
  coverB.setAttribute('transform', `translate(${31 * b} 0)`);
  smallA.style.opacity = step(.12, .5, a); smallB.style.opacity = step(.12, .5, b);
  btn.parentElement.style.setProperty('--p', p);
  Object.assign(cssKnob.style, { left: tw / 2 + k.x - k.a + 'px', top: th / 2 - k.b + 'px', width: 2 * k.a + 'px', height: 2 * k.b + 'px', opacity: k.alpha });
}

/* ───────── Stars ───────── */
let ctx = null;                            // 2D only when there is no WebGL
const verts = new Float32Array(400 * 30);  // x y u v alpha, six corners a star
let quads = 0;
const TINTS = [[146, 198, 255], [112, 172, 255], [64, 128, 250]];
const sprites = TINTS.map(t => ({ star: makeSprite(t, true), dot: makeSprite(t, false) }));

function makeSprite([r, g, b], star) {
  const S = 192, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), m = S / 2;
  const glow = x.createRadialGradient(m, m, 0, m, m, m);
  glow.addColorStop(0, `rgba(${r},${g},${b},${star ? .62 : .8})`);
  glow.addColorStop(.18, `rgba(${r},${g},${b},${star ? .27 : .32})`);
  glow.addColorStop(.5, `rgba(${r},${g},${b},.07)`);
  glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = glow; x.fillRect(0, 0, S, S);
  x.translate(m, m);
  const core = x.createRadialGradient(0, 0, 0, 0, 0, star ? 62 : 15);
  core.addColorStop(0, `rgb(${lerp(r, 255, .72) | 0},${lerp(g, 255, .72) | 0},255)`);
  core.addColorStop(.32, `rgba(${r},${g},${b},1)`);
  core.addColorStop(1, `rgba(${r},${g},${b},${star ? .75 : 0})`);
  x.fillStyle = core; x.beginPath();
  if (star) {
    const R = 62, k = 4.5, j = 13;
    x.moveTo(0, -R); x.bezierCurveTo(k, -j, j, -k, R, 0); x.bezierCurveTo(j, k, k, j, 0, R);
    x.bezierCurveTo(-k, j, -j, k, -R, 0); x.bezierCurveTo(-j, -k, -k, -j, 0, -R);
  } else x.arc(0, 0, 15, 0, 7);
  x.fill();
  return c;
}

const rnd = (a, b) => a + Math.random() * (b - a);
let burst = [], ambient = [];

/* Point on the capsule outline + its outward normal, by perimeter fraction */
function outline(f) {
  const r = th / 2, s = tw - th, per = 2 * s + 2 * Math.PI * r;
  let d = (((f % 1) + 1) % 1) * per;
  if (d < s) return [-s / 2 + d, -r, 0, -1];
  d -= s;
  if (d < Math.PI * r) { const a = d / r - Math.PI / 2; return [s / 2 + r * Math.cos(a), r * Math.sin(a), Math.cos(a), Math.sin(a)]; }
  d -= Math.PI * r;
  if (d < s) return [s / 2 - d, r, 0, 1];
  d -= s;
  const a = d / r + Math.PI / 2;
  return [-s / 2 + r * Math.cos(a), r * Math.sin(a), Math.cos(a), Math.sin(a)];
}

function makeBurst() {
  const n = Math.round(lerp(64, 118, step(380, 1300, W))), off = Math.random();
  const list = [];
  for (let i = 0; i < n; i++) {
    const [x, y, nx, ny] = outline(off + (i + rnd(-.4, .4)) / n);
    // fan out from the centre as well as along the normal
    const l = Math.hypot(x, y) || 1;
    let dx = nx * .7 + x / l * .62 + rnd(-.22, .22), dy = ny * .7 + y / l * .62 + rnd(-.22, .22);
    const dl = Math.hypot(dx, dy); dx /= dl; dy /= dl;
    // travel toward this direction's edge of the screen, a few leave it
    const room = Math.min((W / 2 - Math.abs(x)) / Math.max(Math.abs(dx), .05), (H / 2 - Math.abs(y)) / Math.max(Math.abs(dy), .05));
    const near = Math.pow(Math.random(), .8);
    const big = Math.random();
    const isStar = Math.random() < .66;
    list.push({
      x, y, dx, dy,
      dist: Math.max(room, th * .3) * lerp(.2, 1.02, near),
      at: .20 + .56 * Math.pow(Math.random(), 1.15),   // released when p passes this value
      born: 0, life: rnd(2.3, 4.6), k: rnd(1.15, 2.1),
      size: (isStar ? (big > .88 ? rnd(34, 52) : big > .5 ? rnd(16, 27) : rnd(7, 13)) : rnd(4, 9)) * lerp(.72, 1.1, step(380, 1300, W)),
      star: isStar, tint: Math.random() < .42 ? 0 : Math.random() < .6 ? 1 : 2,
      rot: rnd(-.25, .25), spin: rnd(-.16, .16), curl: rnd(-.09, .09),
      tw: rnd(2.2, 4.6), ph: rnd(0, 6.28), a: rnd(.6, 1)
    });
  }
  burst = burst.filter(s => s.born).concat(list);
}

function seedAmbient() {
  const n = Math.round(lerp(13, 20, step(380, 1300, W)));
  const sc = lerp(.8, 1.1, step(380, 1300, W));
  ambient = [];
  for (let i = 0; i < n; i++) {
    let best = null, bd = -1;
    for (let j = 0; j < 24; j++) {                      // best-candidate: even, unclumped
      const x = rnd(-.47, .47) * W, y = rnd(-.46, .46) * H;
      const cx = Math.max(Math.abs(x) - (tw - th) / 2, 0), clear = Math.hypot(cx, y) - th / 2;
      if (clear < 26) continue;
      let d = 1e9; for (const s of ambient) d = Math.min(d, Math.hypot(s.x - x, s.y - y));
      if (d > bd) { bd = d; best = { x, y }; }
    }
    if (!best) continue;
    const star = i % 4 !== 3;
    ambient.push({ ...best, star, size: (star ? (i % 5 === 0 ? rnd(24, 32) : rnd(11, 18)) : rnd(4.5, 7)) * sc, tint: i % 3, sp: rnd(.42, .85), ph: rnd(0, 6.28), at: rnd(.62, .92) });
  }
}

const CORNER = [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]];
function put(s, x, y, size, alpha, rot) {
  if (alpha < .004) return;
  const d = size * (s.star ? 96 / 62 : 96 / 15 * .5) * 2;
  if (gl) {
    if (quads >= 400) return;
    const c = Math.cos(rot) * d / 2, n = Math.sin(rot) * d / 2, u = s.tint / 4, v = s.star ? 0 : .5, o = quads++ * 30;
    for (let i = 0; i < 6; i++) {
      const [l, t] = CORNER[i];
      verts[o + i * 5] = (x + l * c - t * n) * 2 / W; verts[o + i * 5 + 1] = -(y + l * n + t * c) * 2 / H;
      verts[o + i * 5 + 2] = u + (l + 1) / 8; verts[o + i * 5 + 3] = v + (t + 1) / 4; verts[o + i * 5 + 4] = Math.min(alpha, 1);
    }
    return;
  }
  const im = sprites[s.tint][s.star ? 'star' : 'dot'];
  ctx.globalAlpha = Math.min(alpha, 1);
  if (rot) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(im, -d / 2, -d / 2, d, d); ctx.restore(); }
  else ctx.drawImage(im, x - d / 2, y - d / 2, d, d);
}

function drawStars(now) {
  if (!gl) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, starsCv.width, starsCv.height);
    ctx.setTransform(dpr, 0, 0, dpr, W / 2 * dpr, H / 2 * dpr);
    ctx.globalCompositeOperation = 'lighter';
  }
  if (p < .001 && !burst.length) return;
  // everything settles with the same p on the way back
  const leaving = target === 0 ? step(.12, .92, p) : 1;
  const settle = target === 0 ? 1 - p : 0;

  burst = burst.filter(s => {
    if (!s.born) {
      if (target === 0) return false;
      if (p < s.at) return true;
      s.born = now;
    }
    const t = now - s.born, u = t / s.life;
    if (u >= 1) return false;
    const out = 1 - Math.exp(-s.k * t);
    const go = s.dist * (out * .9 + u * .1) * (1 - settle * .10);
    const bend = s.curl * go * out;
    const x = s.x + s.dx * go - s.dy * bend, y = s.y + s.dy * go + s.dx * bend + settle * 14;
    const env = step(0, .11, u) * Math.pow(1 - step(.28, 1, u), 1.25);
    const tw = .78 + .22 * Math.sin(t * s.tw + s.ph);
    put(s, x, y, s.size * (.45 + .55 * step(0, .2, u)) * (1 - .5 * u) / 2, env * tw * s.a * leaving, s.star ? s.rot + s.spin * t : 0);
    return true;
  });

  for (const s of ambient) {
    const on = step(s.at - .25, s.at + .08, p) * leaving;
    if (!on) continue;
    const w = rm.matches ? .62 : Math.pow(.5 + .5 * Math.sin(now * s.sp * 1.7 + s.ph), 1.7);
    put(s, s.x, s.y + settle * 12, s.size * (.78 + .22 * w) / 2, on * (.12 + .78 * w), 0);
  }
}

/* ───────── Loop: only runs while something is changing ───────── */
let raf = 0, dirty = true, wet = true, clock = 0, even = false, busy = false;
function frame(ms) {
  raf = 0;
  const now = ms / 1000, gap = now - clock, dt = clamp(gap, 0, .05);
  clock = now;
  if (busy) pace(gap); else if (live && !move && !leanMove) settleRes();
  if (move) {
    const s = sampleMove(now);
    p = clamp(s.x); dirty = true;
    if (s.done) { p = move.to; move = null; if (inside) leanTo(1, now, 1.1); }
  }
  if (leanMove) {
    const s = sampleCurve(leanMove, now);
    lean = clamp(s.x); dirty = true;
    if (s.done) { lean = leanMove.to; leanMove = null; }
  }
  // hovering lets the water drift; a drop pushes it harder, then it calms
  drops = drops.filter(d => now - d.t0 < DURATION * 1.75);
  const push = drops.reduce((m, d) => Math.max(m, dropState(d, now).amp), 0);
  speed += (lean * .17 + push * .42 - speed) * (1 - Math.exp(-dt * 3.2));
  if (speed < .002 && !lean && !push) speed = 0;
  if (speed) { flow += speed * dt; dirty = true; }
  if (lean) { breath += dt; dirty = true; } else breath = 0;
  if (drops.length) dirty = true;

  // at rest only the ambient stars twinkle: half the frames are plenty
  busy = dirty || burst.length > 0;
  even = !even;
  if (busy || even) {
    const k = knob(p);
    if (gl) {
      // under a hover the water drifts well under a pixel a frame: every other frame is plenty
      if (dirty) wet = true;
      if (move || drops.length || burst.length || !live || even) drawWater(now);
      if (dirty) drawGlass(k);
    } else drawStars(now);
    if (dirty) drawIcon(k);
    dirty = false;
  }
  if (move || leanMove || lean || speed || drops.length || burst.length || (p > 0 && !rm.matches) || live) wake();
}
function wake() { if (!raf) raf = requestAnimationFrame(frame); }

function flip(e) {
  const now = performance.now() / 1000, fresh = !move;
  target = target ? 0 : 1;
  btn.setAttribute('aria-checked', String(!!target));
  goLive();
  startMove(target, now);
  if (lean || leanMove) leanTo(0, now, .7);
  if (rm.matches) dye.dir = 0;
  else {
    // keyboard presses have no pointer: the drop falls on the knob itself
    const byPointer = e && e.detail > 0;
    fall(byPointer ? e.clientX - W / 2 : knob(p).x, byPointer ? H / 2 - e.clientY : 0, now, fresh);
    if (target) makeBurst();
  }
  wake();
}

btn.addEventListener('click', flip);
// real pointers only: a tap also fires pointerenter, and must go straight to the switch
btn.addEventListener('pointerenter', e => {
  if (e.pointerType === 'touch' || rm.matches) return;
  inside = true;
  if (!move) { goLive(); leanTo(1, performance.now() / 1000, .7); }
  wake();
});
btn.addEventListener('pointerleave', e => {
  if (e.pointerType === 'touch') return;
  inside = false;
  if (lean || leanMove) leanTo(0, performance.now() / 1000, .7); wake();
});
addEventListener('resize', () => { layout(); wake(); });
rm.addEventListener('change', () => { dirty = true; wake(); });

if (!initGL()) { gl = null; ctx = starsCv.getContext('2d'); root.classList.add('no-gl'); }
layout();
if (gl) { setRes(true, 0); drawWater(0); drawGlass(knob(p)); setRes(false, 0); }   // warm up, so the first click starts at once
wake();
})();
