
/**
 * A UPI deep link (NPCI "upi://pay" format). On a phone it opens GPay, PhonePe, Paytm
 * or any UPI app with the payee, amount and note filled in. The person still confirms
 * the payment with their UPI PIN in that app.
 */
export function upiLink({ upi, name, amount, note }) {
  const params = [
    ['pa', upi],
    ['pn', name],
    ['am', (amount / 100).toFixed(2)],
    ['cu', 'INR'],
    ['tn', note],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  return `upi://pay?${params}`;
}

