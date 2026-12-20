export const PLANS = { basic: 'Basic', premium: 'Premium', vip: 'VIP' };

// În română, numerele de la 20 în sus cer „de”: 19 zile, 20 de zile.
function counted(count, one, many) {
  if (count === 1) return one;
  const rest = count % 100;
  return `${count.toLocaleString('ro-RO')} ${rest === 0 || rest > 19 ? 'de ' : ''}${many}`;
}
export const formatDays = (days) => counted(days, '1 zi', 'zile');
export const people = (count) => counted(count, 'o persoană', 'persoane');
