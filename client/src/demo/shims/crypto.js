// Demo: node:crypto dan server kodiga kerakli qism (brauzer Web Crypto asosida)
function randomInt(a, b) {
  const [min, max] = b === undefined ? [0, a] : [a, b];
  const range = max - min;
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / range) * range; // teng taqsimot (rejection sampling)
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return min + (buf[0] % range);
}

export default { randomInt };
export { randomInt };
