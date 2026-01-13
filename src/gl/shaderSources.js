export const VS = `#version 300 es
precision highp float;

layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in float aH;

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;

out vec3 vPosW;
out vec3 vNor;

void main() {
  vec4 posW = uModel * vec4(aPos, 1.0);
  vPosW = posW.xyz;
  vNor = mat3(uModel) * aNor;
  gl_Position = uProj * uView * posW;
}
`;

export const FS = `#version 300 es
precision highp float;

in vec3 vPosW;
in vec3 vNor;

uniform vec3 uLightDir;
uniform float uAmbient;
uniform float uDiffuse;

uniform float uSeaLevel;
uniform float uGrassLevel;
uniform float uRockLevel;
uniform float uSnowLevel;

out vec4 fragColor;

vec3 terrainColor(float y) {
  vec3 water = vec3(0.06, 0.30, 0.82);
  vec3 grass = vec3(0.12, 0.62, 0.18);
  vec3 rock  = vec3(0.52, 0.48, 0.44);
  vec3 snow  = vec3(0.98, 0.98, 1.00);

  float t0 = smoothstep(uSeaLevel, uGrassLevel, y);
  float t1 = smoothstep(uGrassLevel, uRockLevel, y);
  float t2 = smoothstep(uRockLevel, uSnowLevel, y);

  vec3 c = mix(water, grass, t0);
  c = mix(c, rock, t1);
  c = mix(c, snow, t2);
  return c;
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbmDetail(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  float f = 1.0;
  for (int i = 0; i < 4; i++) {
    s += a * valueNoise(p * f);
    f *= 2.0;
    a *= 0.5;
  }
  return s;
}

vec3 saturateColor(vec3 c, float s) {
  float g = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(vec3(g), c, s);
}

vec3 contrastColor(vec3 c, float k) {
  return (c - 0.5) * k + 0.5;
}

void main() {
  vec3 n = normalize(vNor);
  vec3 l = normalize(-uLightDir);
  float ndl = max(0.0, dot(n, l));
  float lit = uAmbient + ndl * uDiffuse;

  float y = vPosW.y;
  vec3 base = terrainColor(y);

  float slope = 1.0 - clamp(n.y, 0.0, 1.0);
  float rockBoost = smoothstep(0.35, 0.85, slope);
  base = mix(base, vec3(0.62, 0.58, 0.54), 0.28 * rockBoost);

  float d = fbmDetail(vPosW.xz * 0.08);
  base *= (0.90 + 0.12 * d);

  vec3 col = base * lit;

  col = saturateColor(col, 1.22);
  col = contrastColor(col, 1.10);
  col = clamp(col, 0.0, 1.0);

  col = pow(col, vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}
`;