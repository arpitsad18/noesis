/**
 * A small WebGL2 forward renderer: one shadow-casting torch, a second torch for the
 * other person, a few dim point lights, dust, and a film pass. No dependencies.
 */

import { chain, clamp, mul, perspective, transformPoint, viewMatrix } from './math.js';
import { STRIDE } from './mesh.js';
import { createTextureArray } from './textures.js';

const SHADOW = 1024;
const MAX_LIGHTS = 4;

const WORLD_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aUv;
layout(location=3) in vec4 aCol;
layout(location=4) in float aLayer;
uniform mat4 uVP, uM, uShadowVP;
out vec3 vP; out vec3 vN; out vec2 vUv; out vec4 vCol; out vec4 vS; flat out float vLayer;
void main(){
  vec4 w = uM * vec4(aPos,1.0);
  vP = w.xyz; vN = mat3(uM) * aNor; vUv = aUv; vCol = aCol; vLayer = aLayer;
  // Looked up from just off the surface, so light that grazes it does not shadow itself.
  vS = uShadowVP * vec4(w.xyz + normalize(vN)*0.014, 1.0);
  gl_Position = uVP * w;
}`;

const WORLD_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
precision highp sampler2DShadow;
in vec3 vP; in vec3 vN; in vec2 vUv; in vec4 vCol; in vec4 vS; flat in float vLayer;
uniform sampler2DArray uTex; uniform sampler2DShadow uShadow; uniform sampler2D uDecal;
uniform int uMode;
uniform vec3 uEye, uTorchPos, uTorchDir, uTorchCol, uOtherPos, uOtherDir, uOtherCol, uAmbient, uRoomMin, uRoomMax, uTint;
uniform vec2 uCone;
uniform vec4 uLightPos[${MAX_LIGHTS}]; uniform vec3 uLightCol[${MAX_LIGHTS}];
uniform float uTime, uFog;
out vec4 o;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float n = dot(i, vec3(1.0,57.0,113.0));
  vec4 a = fract(sin(vec4(n,n+1.0,n+57.0,n+58.0))*43758.5453);
  vec4 b = fract(sin(vec4(n+113.0,n+114.0,n+170.0,n+171.0))*43758.5453);
  vec4 c = mix(a,b,f.z); vec2 d = mix(c.xz,c.yw,f.x); return mix(d.x,d.y,f.y);
}
float shadow(){
  vec3 s = vS.xyz/vS.w*0.5+0.5;
  if (vS.w<0.0 || s.x<0.0||s.x>1.0||s.y<0.0||s.y>1.0) return 1.0;
  float r=0.0, a = hash(gl_FragCoord.xy)*6.283;
  mat2 m = mat2(cos(a),sin(a),-sin(a),cos(a));
  vec2 k[5] = vec2[5](vec2(0.0),vec2(0.9,0.3),vec2(-0.6,0.75),vec2(-0.5,-0.8),vec2(0.55,-0.6));
  for(int i=0;i<5;i++) r += texture(uShadow, vec3(s.xy + m*k[i]*1.7/${SHADOW}.0, s.z-0.0007));
  return r*0.2;
}
vec3 spot(vec3 pos, vec3 dir, vec3 col, vec2 cone, vec3 n, vec3 v, float gloss){
  vec3 L = pos - vP; float d = length(L); L /= d;
  float c = dot(-L, dir);
  float edge = smoothstep(cone.x, cone.y, c);
  float ring = 0.94 + 0.06*cos(acos(clamp(c,-1.0,1.0))*46.0);
  float hot = pow(smoothstep(cone.x, 1.0, c), 2.2);
  float fall = mix(0.34,1.0,smoothstep(0.3,3.6,d))/(1.0+0.16*d*d);
  float nl = max(dot(n,L),0.0)*0.92+0.08*max(dot(n,L)*0.5+0.5,0.0);
  vec3 h = normalize(L+v);
  float sp = pow(max(dot(n,h),0.0), 26.0)*gloss;
  return col*(edge*ring*(0.34+1.25*hot))*fall*(nl+sp);
}
void main(){
  vec4 tex = texture(uTex, vec3(vUv, vLayer));
  vec3 alb = vCol.rgb * uTint; float alpha = 1.0;
  vec3 n = normalize(vN);
  if(!gl_FrontFacing) n = -n;
  vec3 v = normalize(uEye - vP);
  float dist = length(uEye - vP);
  if (uMode==1) {
    vec4 d = texture(uDecal, vUv);
    if (d.a < 0.02) discard;
    alb *= d.rgb/max(d.a,0.001); alpha = d.a;
  } else {
    alb *= tex.rgb*tex.rgb*1.7;
    // Surface relief from the painted height.
    float ht = tex.g;
    vec3 px = dFdx(vP), py = dFdy(vP);
    vec3 r1 = cross(py,n), r2 = cross(n,px); float det = dot(px,r1);
    vec3 g = sign(det)*(dFdx(ht)*r1 + dFdy(ht)*r2);
    n = normalize(abs(det)*n - g*0.012*smoothstep(9.0,1.0,dist));
    // Damp, and years.
    float grime = vnoise(vP*vec3(1.3,0.9,1.3))*0.6 + vnoise(vP*4.1)*0.4;
    alb *= mix(0.55, 1.12, smoothstep(0.18,0.75,grime));
    alb = mix(alb, alb*vec3(0.62,0.6,0.5), smoothstep(0.62,0.82,vnoise(vP*vec3(0.8,0.35,0.8)+7.0)));
  }
  vec3 a = smoothstep(vec3(0.0),vec3(0.75,0.55,0.75), vP-uRoomMin+0.02);
  vec3 b = smoothstep(vec3(0.0),vec3(0.75,0.6,0.75), uRoomMax-vP+0.02);
  float ao = mix(0.35,1.0, min(min(a.x*b.x+0.35,1.0)*min(a.z*b.z+0.35,1.0), 1.0))*mix(0.6,1.0,a.y*b.y);
  float gloss = (vLayer==6.0||vLayer==7.0||vLayer==5.0) ? 0.55 : (vLayer==0.0 ? 0.22 : 0.07);
  float up = n.y*0.5+0.5;
  vec3 light = uAmbient*(0.55+0.45*up)*ao;
  float sh = shadow();
  if (dot(uTorchCol,uTorchCol)>0.0) light += spot(uTorchPos,uTorchDir,uTorchCol,uCone,n,v,gloss)*sh*mix(0.7,1.0,ao);
  if (dot(uOtherCol,uOtherCol)>0.0) light += spot(uOtherPos,uOtherDir,uOtherCol,vec2(0.80,0.97),n,v,gloss);
  for(int i=0;i<${MAX_LIGHTS};i++){
    vec3 L = uLightPos[i].xyz - vP; float d = length(L); L/=d;
    float f = clamp(1.0 - d/uLightPos[i].w, 0.0, 1.0);
    light += uLightCol[i]*f*f/(0.6+d*d)*(max(dot(n,L),0.0)*0.85+0.15)*ao;
  }
  // The torch bounces a little, so that the dark is never quite empty.
  light += uTorchCol*0.012*ao/(1.0+0.09*dist*dist);
  vec3 c = alb*light + vCol.rgb*vCol.a*uTint;
  c *= exp(-uFog*max(0.0,dist-1.5));
  c = 1.0-exp(-c*1.35);
  c = pow(c, vec3(0.5));
  c += (hash(gl_FragCoord.xy+fract(uTime)*61.0)-0.5)/140.0;
  o = vec4(c, alpha);
}`;

const DEPTH_VS = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uVP, uM; void main(){ gl_Position = uVP*uM*vec4(aPos,1.0); }`;
const DEPTH_FS = `#version 300 es
precision mediump float; void main(){}`;

const DUST_VS = `#version 300 es
layout(location=0) in vec4 aSeed;
uniform mat4 uVP; uniform vec3 uEye, uTorchPos, uTorchDir, uRoomMin, uRoomMax; uniform float uTime, uScale, uTorchOn;
out float vA;
void main(){
  vec3 size = uRoomMax-uRoomMin;
  vec3 p = fract(aSeed.xyz + vec3(sin(uTime*0.11+aSeed.w*40.0)*0.02, -uTime*0.004*(0.4+aSeed.w), cos(uTime*0.09+aSeed.w*70.0)*0.02));
  p = uRoomMin + p*size;
  vec3 L = p-uTorchPos; float d=length(L);
  float c = dot(L/d, uTorchDir);
  vA = uTorchOn*smoothstep(0.86,0.985,c)*smoothstep(7.0,1.0,d)*smoothstep(0.25,0.8,d)*(0.35+0.65*aSeed.w);
  gl_Position = uVP*vec4(p,1.0);
  gl_PointSize = clamp(uScale*(0.004+0.007*aSeed.w)/gl_Position.w, 1.0, 9.0);
}`;
const DUST_FS = `#version 300 es
precision mediump float; in float vA; out vec4 o;
void main(){ float r = length(gl_PointCoord-0.5)*2.0; o = vec4(vec3(1.0,0.9,0.72)*vA*0.32*smoothstep(1.0,0.1,r),1.0); }`;

const GLOW_VS = `#version 300 es
uniform mat4 uVP; uniform vec4 uPos; uniform float uScale;
void main(){ gl_Position = uVP*vec4(uPos.xyz,1.0); gl_PointSize = clamp(uScale*uPos.w/gl_Position.w, 2.0, 900.0); }`;
const GLOW_FS = `#version 300 es
precision mediump float; uniform vec3 uCol; out vec4 o;
void main(){ vec2 q = gl_PointCoord-0.5; float r = length(q)*2.0;
  float core = smoothstep(0.13,0.02,r); float halo = pow(max(0.0,1.0-r),3.4)*0.5;
  float streak = pow(max(0.0,1.0-abs(q.y)*26.0),2.0)*pow(max(0.0,1.0-abs(q.x)*2.0),3.0)*0.3;
  o = vec4(uCol*(core+halo+streak),1.0); }`;

const POST_VS = `#version 300 es
out vec2 uv; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv=p; gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
const POST_FS = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uScene; uniform vec2 uRes; uniform float uTime,uFade,uStrain,uShake,uGrain,uLid; uniform vec3 uVeil; out vec4 o;
float hash(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x); }
void main(){
  vec2 c = uv-0.5; float r2 = dot(c,c);
  vec2 q = uv + c*r2*(0.05+uStrain*0.12);
  q.x += (hash(vec2(floor(uv.y*uRes.y/3.0),floor(uTime*24.0)))-0.5)*uShake*0.012;
  vec2 ca = c*r2*(0.006+uStrain*0.03);
  vec3 col = vec3(texture(uScene,q+ca).r, texture(uScene,q).g, texture(uScene,q-ca).b);
  vec3 blur = vec3(0.0);
  for(int i=0;i<8;i++){ float a=float(i)*0.785; blur += max(texture(uScene,q+vec2(cos(a),sin(a)*uRes.x/uRes.y)*0.014).rgb-0.42,0.0); }
  col += blur*0.085;
  col = mix(col, vec3(dot(col,vec3(0.3,0.59,0.11)))*vec3(0.9,0.98,1.04), 0.22+uStrain*0.35);
  col *= 1.0 - smoothstep(0.16,0.62,r2)*(0.78+uStrain*0.2);
  float g = hash(gl_FragCoord.xy+fract(uTime*7.13)*311.0)-0.5;
  col += g*uGrain*(0.045+0.03*(1.0-dot(col,vec3(0.333))));
  float lid = smoothstep(0.0,0.06, abs(c.y)-0.56*(1.0-uLid)-0.02);
  col *= 1.0 - lid*step(0.001,uLid);
  col = mix(col, uVeil, 0.0) * (1.0-uFade) + uVeil*uFade;
  o = vec4(col,1.0);
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0;
  for (let i = 0; i < n; i += 1) {
    const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

const project = (vp, point) => {
  const q = transformPoint(vp, point);
  if (q[3] <= 0.01) return { x: q[0] < 0 ? -1 : 2, y: 0.5, behind: true };
  return { x: (q[0] / q[3]) * 0.5 + 0.5, y: 0.5 - (q[1] / q[3]) * 0.5, behind: false };
};

/** For browsers without WebGL2: the house still works, but the lights are off. */
export function createBlindRenderer() {
  let width = 1;
  let height = 1;
  return {
    gl: null,
    resize(w, h) { width = w; height = h; },
    upload: () => ({ count: 0 }),
    free() {},
    render: ({ camera }) => mul(perspective(camera.fov, width / Math.max(1, height), 0.03, 60), viewMatrix(camera.pos, camera.yaw, camera.pitch, camera.roll)),
    project,
    get size() { return { width, height }; },
  };
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const world = program(gl, WORLD_VS, WORLD_FS);
  const depth = program(gl, DEPTH_VS, DEPTH_FS);
  const dust = program(gl, DUST_VS, DUST_FS);
  const glow = program(gl, GLOW_VS, GLOW_FS);
  const post = program(gl, POST_VS, POST_FS);
  const textures = createTextureArray(gl);
  const emptyVao = gl.createVertexArray();

  const shadowTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const shadowFbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.drawBuffers([gl.NONE]);

  const sceneFbo = gl.createFramebuffer();
  let sceneTex = null;
  let sceneDepth = null;
  let width = 0;
  let height = 0;

  const dustVao = gl.createVertexArray();
  gl.bindVertexArray(dustVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  const seeds = new Float32Array(260 * 4).map(() => Math.random());
  gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  function resize(w, h) {
    if (w === width && h === height) return;
    width = w;
    height = h;
    canvas.width = w;
    canvas.height = h;
    if (sceneTex) gl.deleteTexture(sceneTex);
    if (sceneDepth) gl.deleteRenderbuffer(sceneDepth);
    sceneTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    sceneDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, sceneDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sceneDepth);
  }

  function upload({ data, index }) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    let off = 0;
    [3, 3, 2, 4, 1].forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, off * 4);
      off += size;
    });
    gl.bindVertexArray(null);
    return { vao, vbo, ibo, count: index.length };
  }

  function free(mesh) {
    gl.deleteVertexArray(mesh.vao);
    gl.deleteBuffer(mesh.vbo);
    gl.deleteBuffer(mesh.ibo);
  }

  function projection(fov) {
    return perspective(fov, width / Math.max(1, height), 0.03, 60);
  }

  function render(scene) {
    if (!width) return null;
    const { camera, torch, other, lights, nodes, room, time, film, ambient } = scene;
    const vp = mul(projection(camera.fov), viewMatrix(camera.pos, camera.yaw, camera.pitch, camera.roll));

    // Torch shadow map.
    const tYaw = Math.atan2(torch.dir[0], -torch.dir[2]);
    const tPitch = Math.asin(clamp(torch.dir[1], -1, 1));
    const shadowVP = chain(perspective(1.25, 1, 0.12, 24), viewMatrix(torch.pos, tYaw, tPitch));
    const lit = torch.power > 0.01;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (lit) {
      gl.useProgram(depth.p);
      gl.uniformMatrix4fv(depth.u.uVP, false, shadowVP);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 3);
      for (const node of nodes) {
        if (!node.mesh || node.hidden || node.decal || node.noShadow) continue;
        gl.uniformMatrix4fv(depth.u.uM, false, node.matrix);
        gl.bindVertexArray(node.mesh.vao);
        gl.drawElements(gl.TRIANGLES, node.mesh.count, gl.UNSIGNED_INT, 0);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    // The room.
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const { p, u } = world;
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.uniform1i(u.uTex, 0);
    gl.uniform1i(u.uShadow, 1);
    gl.uniform1i(u.uDecal, 2);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    gl.uniformMatrix4fv(u.uShadowVP, false, shadowVP);
    gl.uniform3fv(u.uEye, camera.pos);
    gl.uniform3fv(u.uTorchPos, torch.pos);
    gl.uniform3fv(u.uTorchDir, torch.dir);
    gl.uniform3fv(u.uTorchCol, torch.color.map((v) => v * torch.power));
    gl.uniform2fv(u.uCone, torch.cone);
    gl.uniform3fv(u.uOtherPos, other?.pos ?? [0, -50, 0]);
    gl.uniform3fv(u.uOtherDir, other?.dir ?? [0, -1, 0]);
    gl.uniform3fv(u.uOtherCol, (other?.color ?? [0, 0, 0]).map((v) => v * (other?.power ?? 0)));
    gl.uniform3fv(u.uAmbient, ambient);
    gl.uniform3fv(u.uRoomMin, room.min);
    gl.uniform3fv(u.uRoomMax, room.max);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uFog, scene.fog ?? 0.05);
    const lp = new Float32Array(MAX_LIGHTS * 4);
    const lc = new Float32Array(MAX_LIGHTS * 3);
    for (let i = 0; i < MAX_LIGHTS; i += 1) {
      const l = lights[i];
      lp.set(l ? [...l.pos, l.radius] : [0, -99, 0, 0.1], i * 4);
      if (l) lc.set(l.color.map((v) => v * (l.power ?? 1)), i * 3);
    }
    gl.uniform4fv(u.uLightPos, lp);
    gl.uniform3fv(u.uLightCol, lc);
    gl.activeTexture(gl.TEXTURE2);
    let decals = false;
    for (const pass of [0, 1]) {
      if (pass === 1) {
        if (!decals) break;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-1, -2);
      }
      gl.uniform1i(u.uMode, pass);
      for (const node of nodes) {
        if (!node.mesh || node.hidden) continue;
        if (Boolean(node.decal) !== Boolean(pass)) { decals ||= Boolean(node.decal); continue; }
        if (node.decal) gl.bindTexture(gl.TEXTURE_2D, node.decal);
        gl.uniform3fv(u.uTint, node.tint ?? [1, 1, 1]);
        gl.uniformMatrix4fv(u.uM, false, node.matrix);
        gl.bindVertexArray(node.mesh.vao);
        gl.drawElements(gl.TRIANGLES, node.mesh.count, gl.UNSIGNED_INT, 0);
      }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // Dust in the beam, and the other torch looking back at you.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    if (lit) {
      gl.useProgram(dust.p);
      gl.uniformMatrix4fv(dust.u.uVP, false, vp);
      gl.uniform3fv(dust.u.uTorchPos, torch.pos);
      gl.uniform3fv(dust.u.uTorchDir, torch.dir);
      gl.uniform3fv(dust.u.uRoomMin, room.min);
      gl.uniform3fv(dust.u.uRoomMax, room.max);
      gl.uniform1f(dust.u.uTime, time);
      gl.uniform1f(dust.u.uScale, height);
      gl.uniform1f(dust.u.uTorchOn, clamp(torch.power / 6, 0, 1));
      gl.bindVertexArray(dustVao);
      gl.drawArrays(gl.POINTS, 0, 260);
    }
    if (other && other.power > 0.01) {
      const toEye = [camera.pos[0] - other.pos[0], camera.pos[1] - other.pos[1], camera.pos[2] - other.pos[2]];
      const len = Math.hypot(...toEye) || 1;
      const facing = clamp((toEye[0] * other.dir[0] + toEye[1] * other.dir[1] + toEye[2] * other.dir[2]) / len, 0, 1);
      gl.useProgram(glow.p);
      gl.uniformMatrix4fv(glow.u.uVP, false, vp);
      gl.uniform4fv(glow.u.uPos, [...other.pos, 0.35 + 1.5 * facing ** 10]);
      gl.uniform1f(glow.u.uScale, height);
      gl.uniform3fv(glow.u.uCol, [1, 0.9, 0.72].map((v) => v * (0.25 + 0.9 * facing ** 6) * clamp(other.power / 5, 0, 1)));
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.POINTS, 0, 1);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    // Film.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(post.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform1i(post.u.uScene, 0);
    gl.uniform2f(post.u.uRes, width, height);
    gl.uniform1f(post.u.uTime, time);
    gl.uniform1f(post.u.uFade, film.fade);
    gl.uniform1f(post.u.uStrain, film.strain);
    gl.uniform1f(post.u.uShake, film.shake);
    gl.uniform1f(post.u.uGrain, film.grain);
    gl.uniform1f(post.u.uLid, film.lid);
    gl.uniform3fv(post.u.uVeil, film.veil);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return vp;
  }

  return {
    gl, resize, upload, free, render,
    /** Screen position (0..1) of a world point. */
    project,
    get size() { return { width, height }; },
  };
}
