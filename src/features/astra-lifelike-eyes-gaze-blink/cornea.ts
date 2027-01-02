// Same UVs, depth, skinning and occlusion as the original eyeballs. All
// light is added before the portrait's final lid mask and tone mapping.
export const cornea = /* glsl */ `
{
  vec2 p = (vMapUv - 0.5) * 4.74;
  float r = length(p);
  float pixel = max(length(dFdx(p)), length(dFdy(p)));
  float detail = 1.0 - smoothstep(0.20, 0.80, pixel);
  float aa = clamp(pixel * 0.52, 0.015, 0.3);
  float disc = 1.0 - smoothstep(0.98-aa, 1.035+aa, r);
  float limbal = smoothstep(0.80-aa, 0.98, r) * disc;
  float stroma = smoothstep(0.39, 0.48+aa, r) * (1.0-smoothstep(0.75, 0.97, r));
  float lower = smoothstep(-0.5, 0.65, p.y);
  // A ring of branching radial fibres and an uneven amber collarette.
  // Suppress angular frequencies above the projected sampling limit.
  float strands = 0.0;
  float collar = 0.0;
  if (uIrisDetail > 0.5 && pixel < 0.15 && r > 0.32 && r < 1.05) {
    float a = atan(p.y, p.x);
    float warp = sin(11.0*a + 5.0*r) + 0.45*sin(23.0*a - 4.0*r);
    float phase = 37.0*a + warp + 2.0*r;
    float stepAngle = pixel / r;
    strands = sin(phase) * (1.0-smoothstep(0.035,0.084,stepAngle))
      + 0.62*cos(2.0*phase + 9.0*r + sin(19.0*a)) * (1.0-smoothstep(0.016,0.041,stepAngle));
    collar = 1.0-smoothstep(0.01,0.055+aa,abs(r-0.55-0.033*warp));
  }
  vec3 amber = vec3(0.052,0.027,0.007) * collar;
  // Keep the whites in the shade of the socket even in direct sun.
  float socket = mix(0.55,0.84,lower) * (1.0-0.23*smoothstep(1.1,2.1,abs(p.x)));
  float pigment = 0.73 + stroma*(0.32*lower+0.32*strands) - 0.17*limbal;
  diffuseColor.rgb *= mix(1.0,mix(socket,pigment,disc),detail);
  diffuseColor.rgb += detail * stroma * (amber + vec3(0.009,0.007,0.005)*lower);
  // Smooth tear film over the coloured tissue. A broad sky reflection
  // and a small bright core slide across the iris as the view changes.
  vec3 V = normalize(vViewPosition);
  vec3 reflected = reflect(-V, normal);
  vec2 sky = reflected.xy - vec2(-0.32,0.19);
  float spot = length(sky * vec2(1.0,1.36));
  float flash = 1.0 - smoothstep(0.022,0.092+aa,spot);
  float veil = 1.0 - smoothstep(0.0,0.36+aa,spot);
  float wet = detail * smoothstep(0.45,0.95,reflected.z);
  totalEmissiveRadiance += wet * vec3(0.80,0.92,1.0) * (0.87*flash + 0.075*veil);
  roughnessFactor = mix(roughnessFactor,0.14,disc * detail);
}
`
