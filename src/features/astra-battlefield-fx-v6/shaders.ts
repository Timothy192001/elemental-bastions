// A negative part is the soft light behind a rank, zero is the floor, positive parts are flecks.
export const vertexShader = /* glsl */ `
attribute vec4 anchor;
attribute vec4 effect;
varying vec2 p;
varying vec4 fx;
void main(){
  fx = effect;
  p = position.xy;
  float t = fx.x, part = fx.z, size = anchor.w;
  vec4 eye = modelViewMatrix * vec4(anchor.xyz,1.);
  float depth = -eye.z;
  if(part < 0.){
    // Set the light behind the body so depth testing cuts the silhouette out of the haze.
    eye.z -= .49*size;
    eye.xy += (p*vec2(.83,1.22)+vec2(-.12,1.04))*size;
    fx.x = smoothstep(3.,18.,depth)*(1.-smoothstep(42.,70.,depth));
  } else {
    float a = fx.w + part*2.4;
    if(fx.y > 2.5) a += 2.7*t;
    vec2 dir = vec2(cos(a),sin(a));
    if(part == 0.){
      vec2 q = mat2(dir,vec2(-dir.y,dir.x))*p;
      eye += modelViewMatrix * vec4(q.x*size,.035,q.y*size,0.);
    } else {
      float u = min(1.,t*(1.38+.13*part));
      float h = (fx.y < .5 ? u*1.1 : 2.6*u*(1.-u));
      vec2 d = dir*(.1+.85*u)*size;
      eye += modelViewMatrix * vec4(d.x,.08+h*size,d.y,0.);
      float width = fx.y > 1.5 && fx.y < 2.5 ? .18 : .046;
      eye.xy += p*vec2(width,.105)*size*(1.-u*u);
    }
  }
  gl_Position = projectionMatrix*eye;
  if(depth < 1.1 && part < 0. || depth > 70.) gl_Position = vec4(2.,2.,2.,1.);
}`

export const fragmentShader = /* glsl */ `
varying vec2 p;
varying vec4 fx;
float band(float d,float w){
  return 1.-smoothstep(w,w+max(.012,fwidth(d)),abs(d));
}
void main(){
  float t=fx.x, k=fx.y, r=length(p);
  vec3 tint = k<.5 ? vec3(1.,.27,.035) : k<1.5 ? vec3(.22,.77,1.) :
              k<2.5 ? vec3(.94,.64,.32) : vec3(.55,1.,.81);
  float alpha;
  vec3 col;
  if(fx.z<0.){
    col=mix(tint,vec3(.72,.82,.91),.52);
    alpha=(.065+.14*t)*(1.-smoothstep(.1,1.,r))*(.68+.32*p.y);
  } else if(fx.z>0.){
    float star=min(abs(p.x),abs(p.y)*2.);
    float shape=k<1.5 && k>.5 ? band(star,.09) : 1.-smoothstep(.12,1.,r);
    col=mix(tint,vec3(1.),.45);
    alpha=shape*(1.-smoothstep(.1,.56,t))*(k>1.5 && k<2.5 ? .34 : .94);
  } else {
    float a=atan(p.y,p.x+.00001);
    float grain=sin(13.*a+17.*r)*sin(7.*a-21.*r);
    float wave=.25+.59*(1.-(1.-t)*(1.-t));
    float edge=r-wave+.035*grain;
    float line=band(edge,.023);
    if(k<.5){
      float heat=line*(.65+.35*grain)*(1.-t);
      col=mix(vec3(.052,.018,.01),tint*1.5,heat);
      alpha=.54*(1.-smoothstep(.42,.82,r+.09*grain))+heat;
    } else if(k<1.5){
      float foam=band(edge+.066,.043)*(.58+.42*grain);
      col=mix(tint,vec3(1.),line);
      alpha=.84*line+foam+.18*band(edge+.21,.024);
    } else if(k<2.5){
      float split=band(sin(4.*a+.39*grain)*r,.014);
      col=mix(vec3(.058,.032,.016),tint,line);
      alpha=.82*split*(1.-smoothstep(wave-.17,wave,r))+.34*line;
    } else {
      float curl=sin(3.*a+8.*r);
      col=mix(tint,vec3(1.),.52);
      alpha=.73*band(curl,.068)*band(r-wave+.13,.12)+.32*line;
    }
    alpha*= (1.-smoothstep(.22,1.,t))*(1.-smoothstep(.9,1.,r));
  }
  gl_FragColor=vec4(col,min(alpha,.94));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
