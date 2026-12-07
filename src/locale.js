// Default payout currency from a GitHub profile's free-text location.
// Self-reported, so it only sets the default: the recipient can reply to change it.
const PLACES = {
  cNGN: ['nigeria', 'lagos', 'abuja', 'ibadan', 'port harcourt', 'kano', 'enugu', 'benin city'],
  IDRX: ['indonesia', 'jakarta', 'bandung', 'surabaya', 'yogyakarta', 'bali', 'medan'],
  wARS: ['argentina', 'buenos aires', 'córdoba, ar', 'rosario', 'mendoza'],
  wBRL: ['brazil', 'brasil', 'são paulo', 'sao paulo', 'rio de janeiro', 'belo horizonte', 'brasília', 'brasilia', 'curitiba', 'porto alegre', 'recife'],
  wMXN: ['mexico', 'méxico', 'cdmx', 'guadalajara', 'monterrey'],
  wCOP: ['colombia', 'bogotá', 'bogota', 'medellín', 'medellin', 'cali, co'],
};

/** "Lagos, Nigeria" → "cNGN"; unknown, empty or ambiguous → null. `allowed`: token keys the agent can pay. */
export function currencyFromLocation(location, allowed = Object.keys(PLACES)) {
  const t = String(location ?? '').toLowerCase();
  if (!t.trim()) return null;
  const hits = Object.keys(PLACES).filter((k) => allowed.includes(k) && PLACES[k].some((p) => new RegExp(`(^|[^a-zà-ÿ])${p}([^a-zà-ÿ]|$)`).test(t)));
  return hits.length === 1 ? hits[0] : null;
}
