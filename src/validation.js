export function isValidEmail(email) {
  if (typeof email !== 'string' || email.length > 255 || /\s/.test(email)) {
    return false;
  }

  const atIndex = email.indexOf('@');

  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) {
    return false;
  }

  const domainLabels = email.slice(atIndex + 1).split('.');

  return (
    domainLabels.length >= 2 && domainLabels.every((label) => label.length > 0)
  );
}
