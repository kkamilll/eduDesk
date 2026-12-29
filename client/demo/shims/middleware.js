// Pakiety, które w przeglądarce nie mają nic do zrobienia: nagłówki, ciasteczka i limity żądań.
const skip = () => (_req, _res, next) => next();
export default skip;
export const rateLimit = skip;
