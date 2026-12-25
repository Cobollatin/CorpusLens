declare namespace NodeJS {
  interface ProcessEnv {
    /** Checked and set by next.config.ts, then compiled in. */
    readonly CORPUSLENS_API_BASE_URL: string;
  }
}
