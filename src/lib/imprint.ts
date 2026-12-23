const clean = (value: string | undefined) => value?.trim() || null;

/**
 * Who runs the site. Astro takes the values from the environment or .env at build time; they are
 * never written to the repository. `null` shows a placeholder.
 */
export const imprint = {
  name: clean(import.meta.env.IMPRINT_NAME),
  address: clean(import.meta.env.IMPRINT_ADDRESS)
    ?.split(/\\n|\n|,/)
    .map((line) => line.trim())
    .filter(Boolean),
  email: clean(import.meta.env.IMPRINT_EMAIL),
};
