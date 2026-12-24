// The lobby stage: real-time velvet. A WebGL shader folds the cloth, lights it like velvet (bright at
// grazing angles, dark face-on), opens it like a stage curtain and lets the pointer brush through it.
// If WebGL isn't available the CSS curtains underneath simply stay visible.
// Season 2 (Frostfall): midnight-blue velvet with gold trim, cold moonlight, falling snow and a
// drift of snow along the bottom.
import { reduced } from './fx.js';

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision highp float;
uniform vec2 R;uniform float T,O;uniform vec3 M;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
// Width of one curtain at height y (0 top, 1 bottom), gathered by a tie-back.
float edge(float y,float wide){
  float tied=mix(.30,.13,smoothstep(0.,.62,y))+.07*smoothstep(.62,1.,y);
  return mix(wide*.5+.02,tied,O);
}
// Cloth height. u = 0 at the wall, 1 at the curtain's edge.
float cloth(float u,float y,float side){
  float sway=sin(T*.7+y*3.+side*2.)*.012*y;
  float x=(u+sway)*7.;
  float f=sin(x*6.2831+sin(y*2.2+side)*.7)*.6+sin(x*12.566+1.3+y*1.5)*.16;
  return f+.5*n(vec2(x*1.4,y*2.+T*.05))*.5;
}
void main(){
  vec2 uv=gl_FragCoord.xy/R;float y=1.-uv.y;float asp=R.x/R.y;float wide=1.;
  // Pointer pushes the cloth away from itself.
  vec2 d=vec2((uv.x-M.x)*asp,uv.y-M.y);float push=M.z*exp(-dot(d,d)*9.);
  // Backdrop: cold moonlight on the stage, with a faint aurora up high.
  vec2 c=vec2((uv.x-.5)*asp,uv.y-.56);
  vec3 col=mix(vec3(.010,.022,.062),vec3(.09,.19,.42),exp(-dot(c,c)*2.1));
  col+=vec3(.70,.86,1.)*exp(-dot(c*vec2(.8,1.5),c*vec2(.8,1.5))*4.2)*.16*O;
  float au=sin(uv.x*asp*2.2+T*.18)*.5+.5;
  col+=mix(vec3(.10,.55,.45),vec3(.35,.30,.85),au)*smoothstep(.55,.95,uv.y+.06*sin(uv.x*asp*3.+T*.25))*.16*O;
  // Light shafts sweeping slowly from above.
  for(int i=0;i<3;i++){float fi=float(i);float a=(fi-1.)*.42+sin(T*.22+fi*2.1)*.16;vec2 q=vec2((uv.x-.5)*asp-(fi-1.)*.5,1.18-uv.y);
    float w=abs(q.x-q.y*a);col+=vec3(.72,.88,1.)*smoothstep(.17+q.y*.12,0.,w)*(1.-q.y*.72)*.075*O;}
  float side=uv.x<.5?-1.:1.;float fromWall=uv.x<.5?uv.x:1.-uv.x;
  float w=edge(y,wide)+push*-.05;
  // Soft shadow the curtain throws on the backdrop.
  col*=1.-.6*smoothstep(.10,0.,fromWall-w)*step(w,fromWall);
  if(fromWall<w){
    float u=fromWall/w;float e=.012;
    float a=cloth(u,y,side),b=cloth(u+e,y,side),k=cloth(u,y+.02,side);
    vec3 N=normalize(vec3((a-b)*1.9+push*d.x*3.,(a-k)*2.2+push*d.y*3.,.55));
    vec3 L=normalize(vec3(-.35*side+.1,.55,.75));
    float dif=max(dot(N,L),0.);
    float rim=pow(1.-max(N.z,0.),1.7);            // velvet sheen at grazing angles
    float depth=smoothstep(-1.1,.9,a);
    vec3 base=mix(vec3(.006,.016,.055),vec3(.07,.17,.46),depth);
    vec3 v=base*(.30+.95*dif)+vec3(.45,.70,1.)*rim*depth*.62;
    v+=vec3(.55,.78,1.)*push*.26;
    v*=.82+.18*n(uv*R*.55);                       // nap of the fabric
    float tie=smoothstep(.035,.0,abs(y-.62-.05*(1.-u)))*O;    // gold rope
    vec3 rope=mix(vec3(.42,.22,.04),vec3(1.,.84,.45),.5+.5*sin((u*w*asp*90.)+(y*130.)));
    v=mix(v,rope*(.5+.7*dif+.25),tie*.96);
    float trim=smoothstep(.975,.99,u);            // gold hem
    v=mix(v,mix(vec3(.45,.25,.05),vec3(1.,.86,.5),.5+.5*sin(y*R.y*.9)),trim*.85);
    v*=1.-.45*smoothstep(.55,1.,y)*(1.-u)-.25*smoothstep(.1,0.,y);
    col=v;
  }
  // Scalloped valance with a gold fringe, hanging in front.
  float sx=fract(uv.x*asp*3.6)-.5;float drop=.125+.075*sqrt(max(0.,1.-sx*sx*4.))+.004*sin(T+uv.x*9.);
  if(y<drop+.10){float sh=smoothstep(drop+.10,drop,y);if(y>drop)col*=1.-.5*sh;}
  if(y<drop){
    float q=y/drop;float fold=sin(sx*30.+q*2.)*.5+.5;float fr=smoothstep(drop-.034,drop-.030,y);
    vec3 v=mix(vec3(.012,.03,.10),vec3(.09,.22,.56),fold*.55+.35*q)*(.55+.55*(1.-abs(sx)*1.2));
    v+=vec3(.5,.75,1.)*pow(fold,6.)*.16;
    vec3 gold=mix(vec3(.46,.25,.05),vec3(1.,.87,.52),.5+.5*sin(uv.x*R.x*1.1));
    col=mix(v,gold,fr);
  }
  // Snow piled along the front of the stage.
  float drift=smoothstep(.955,.985,y+.018*n(vec2(uv.x*asp*6.,1.))+.01*n(vec2(uv.x*asp*19.,4.)));
  col=mix(col,vec3(.80,.89,1.)*(.86+.14*n(uv*R*.4)),drift*.92);
  // Falling snow, three layers deep, in front of everything.
  for(int i=0;i<3;i++){float fi=float(i);float sc=5.+fi*4.;vec2 g=vec2(uv.x*asp,uv.y)*sc+vec2(sin(T*.35+fi*1.7+uv.y*3.)*.35,T*(.30-fi*.06));
    vec2 id=floor(g),f=fract(g)-.5;float r=h(id+fi*23.);vec2 o=(vec2(h(id+3.1),h(id+7.7))-.5)*.6;
    float sz=.035+.05*h(id+11.)*(1.-fi*.25);col+=vec3(.92,.96,1.)*smoothstep(sz,sz*.25,length(f-o))*step(.45,r)*(.85-fi*.2);}
  col*=1.-.32*pow(abs(uv.x-.5)*2.,3.);
  gl_FragColor=vec4(pow(col,vec3(.92)),1.);
}`;

// Draws the stage into `host` until it leaves the page. `open` = play the opening.
export function velvetStage(host, { open = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'velvet-gl';
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return () => {};
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('velvet:', gl.getProgramInfoLog(prog)); return () => {}; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(prog, 0, 'p');
  gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);
  const U = (k) => gl.getUniformLocation(prog, k);
  const uR = U('R'), uT = U('T'), uO = U('O'), uM = U('M');

  host.prepend(canvas);
  host.classList.add('gl');
  let alive = true, seen = true, scale = Math.min(1, devicePixelRatio || 1), slow = 0, last = 0;
  const t0 = performance.now();
  const m = { x: 0.5, y: 0.5, z: 0, tx: 0.5, ty: 0.5, tz: 0 };
  const move = (e) => { const r = host.getBoundingClientRect(); m.tx = (e.clientX - r.left) / r.width; m.ty = 1 - (e.clientY - r.top) / r.height; m.tz = 1; };
  const leave = () => { m.tz = 0; };
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerleave', leave);
  const io = new IntersectionObserver((es) => { const on = es[0].isIntersecting; if (on && !seen && alive) { seen = true; requestAnimationFrame(frame); } seen = on; });
  io.observe(host);

  function frame(now) {
    if (!alive || !seen) return;
    if (!canvas.isConnected) return stop();
    if (now - last < 15) return requestAnimationFrame(frame); // 60 fps is plenty on fast screens
    // A slow graphics chip gets a smaller picture instead of a stutter.
    if (last && now - last > 30) { if (++slow > 20 && scale > 0.45) { scale *= 0.75; slow = 0; } } else if (slow) slow--;
    last = now;
    const w = Math.round(host.clientWidth * scale), h = Math.round(host.clientHeight * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    const t = (now - t0) / 1000, calm = reduced();
    const k = open && !calm ? Math.min(1, Math.max(0, (t - 0.35) / 2.1)) : 1;
    m.x += (m.tx - m.x) * 0.09; m.y += (m.ty - m.y) * 0.09; m.z += (m.tz - m.z) * 0.06;
    gl.uniform2f(uR, w, h);
    gl.uniform1f(uT, calm ? 4 : t + 4);
    gl.uniform1f(uO, k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    gl.uniform3f(uM, m.x, m.y, calm ? 0 : m.z);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (calm) setTimeout(() => requestAnimationFrame(frame), 400); else requestAnimationFrame(frame);
  }
  function stop() {
    if (!alive) return;
    alive = false;
    io.disconnect();
    host.removeEventListener('pointermove', move);
    host.removeEventListener('pointerleave', leave);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  requestAnimationFrame(frame);
  return stop;
}
