/** The name of a trap as she reads it. The bank writes it in lower case with hyphens, such as `treaty-rule-mix-up`. */
export const trapName = (trap: string): string =>
  trap
    .replaceAll('-', ' ')
    .replace(/\bmix up\b/g, 'mix-up')
    .replace(/\b(?:comelec|csc|saln|lcm)\b/g, (name) => name.toUpperCase())
    .replace(/\bfilipino\b/g, 'Filipino');
