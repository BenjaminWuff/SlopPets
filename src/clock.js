// What the pet says and when. A phrase is { time: 'HH:MM' or '' (at random), days, text };
// days: 'week' (Mon–Fri), 'all', or one weekday '0'..'6' (0 = Sunday).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PetClock = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const CAFE = '🎶 Un cafecito, riquito riquito 🎶';
  const week = (time, text) => ({ time, days: 'week', text });
  // The built-in template: workday 8:45–17:30, said a few minutes early so people can read it in time.
  const DEFAULT_PHRASES = [
    week('08:40', 'Cinco minutos para marcar. Respira hondo y finge entusiasmo.'),
    week('08:45', 'Empezó la jornada. Ánimo, faltan solo 8 horas y 45 minutos.'),
    week('10:25', CAFE),
    week('11:30', 'Llevo toda la mañana haciendo como que trabajo y nadie se ha dado cuenta.'),
    week('12:50', '¿.50? 👀🍗'),
    week('14:30', 'Qué sueño, papito.'),
    week('15:30', 'Qué fome.'),
    week('16:00', CAFE + ' (el de las 4 es sagrado)'),
    week('17:00', 'Media hora. Empieza a guardar tus cosas, pero disimula.'),
    week('17:20', 'Con más calma el lunes.'),
    week('17:27', 'Ya papito, apaga todo y arranca.'),
    { time: '17:27', days: '5', text: 'Viernes, 17:27. ¿Qué haces todavía leyendo esto?' },
    ...['Qué fome.', CAFE, 'Funciona en mi máquina. Problema tuyo.', 'Otra reunión que pudo ser un correo.',
      '¿Ya es viernes? No. Ok.', 'Si mueves el mouse cada 5 minutos, oficialmente estás trabajando.',
      'No es un bug, es una feature no documentada.', 'Hidrátate. El café cuenta.',
      'Commit del viernes en la tarde: valiente.', 'Ctrl+C, Ctrl+V, y me dicen ingeniero.'].map((text) => week('', text)),
  ];

  // Phrase for this minute, or null. At the same time, a phrase for that very day beats a general one.
  // Random ones come about once an hour, between the first and the last timed phrase of the day.
  function clockMessage(date, phrases, rnd = Math.random) {
    const day = String(date.getDay()), workday = day !== '0' && day !== '6';
    const today = phrases.filter((p) => p.days === day || p.days === 'all' || (p.days === 'week' && workday));
    const pick = (list) => list[Math.floor(rnd() * list.length)] || list[0];
    const now = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    const timed = today.filter((p) => p.time), due = timed.filter((p) => p.time === now);
    if (due.length) {
      const exact = due.filter((p) => p.days === day);
      return { text: pick(exact.length ? exact : due).text, fixed: true };
    }
    const loose = today.filter((p) => !p.time), times = timed.map((p) => p.time).sort();
    if (!loose.length || (times.length && (now < times[0] || now > times[times.length - 1]))) return null;
    return rnd() < 1 / 60 ? { text: pick(loose).text, fixed: false } : null;
  }

  // Friday mode: from 16:30 until the day ends.
  const isFriday = (date) => date.getDay() === 5 && date.getHours() * 60 + date.getMinutes() >= 16 * 60 + 30;
  const FRIDAY = {
    hello: ['Listo. Lo que no salió, no salió.', 'Con más calma el lunes.'],
    phrases: ['Con más calma el lunes.', '¿Subir a producción? ¿Hoy? Jajaja. No.', 'Estoy en reunión. Con una piscola.',
      'Eso no es urgente, es viernes.', 'Si suena el teléfono, no estamos.', 'Yo ya me fui, esto es una grabación.',
      '¿Qué vas a hacer el finde? Yo, nada. Glorioso.', 'Te ves bien hoy. Debe ser la hora.', '¿Sigues aquí? Qué compromiso.'],
    done: ['¡Listo! ¿Vamos?', '¡Listo! Eso era lo último, ¿cierto?', '¡Listo! Cierra todo antes de que pidan otra cosa.'],
  };
  return { clockMessage, DEFAULT_PHRASES, isFriday, FRIDAY };
});
