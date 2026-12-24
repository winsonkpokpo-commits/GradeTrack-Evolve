import type { Traducteur } from "@/lib/langue/traduire";

/** Un format de date ou de nombre par langue, créé une seule fois. */
export function parLocale<F>(creer: (locale: Traducteur["locale"]) => F): (t: Traducteur) => F {
  const formats = new Map<string, F>();
  return ({ locale }) => {
    const format = formats.get(locale) ?? creer(locale);
    formats.set(locale, format);
    return format;
  };
}
