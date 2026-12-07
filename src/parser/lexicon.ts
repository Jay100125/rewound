const LANG: Record<string, string> = {
  ts: 'TypeScript', tsx: 'TypeScript', mts: 'TypeScript', cts: 'TypeScript',
  js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript',
  py: 'Python', ipynb: 'Python', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', kts: 'Kotlin',
  swift: 'Swift', rb: 'Ruby', php: 'PHP', cs: 'C#', c: 'C', h: 'C', cpp: 'C++', cc: 'C++', hpp: 'C++',
  scala: 'Scala', dart: 'Dart', lua: 'Lua', ex: 'Elixir', exs: 'Elixir', zig: 'Zig', r: 'R',
  sh: 'Shell', bash: 'Shell', zsh: 'Shell', ps1: 'PowerShell', sql: 'SQL',
  html: 'HTML', htm: 'HTML', css: 'CSS', scss: 'CSS', sass: 'CSS', less: 'CSS', vue: 'Vue', svelte: 'Svelte',
  md: 'Markdown', mdx: 'Markdown', json: 'JSON', yaml: 'YAML', yml: 'YAML', toml: 'TOML', xml: 'XML',
  tf: 'Terraform', dockerfile: 'Docker', gradle: 'Gradle',
}

// docs and config formats are files, not languages you "code in"
const NOT_CODE = new Set(['Markdown', 'JSON', 'YAML', 'TOML', 'XML'])

/** the programming language of a file, or null for docs/config/unknown */
export function codeLanguageOf(path: string): string | null {
  const l = languageOf(path)
  return l && !NOT_CODE.has(l) ? l : null
}

export function languageOf(path: string): string | null {
  const name = path.split(/[\\/]/).pop()?.toLowerCase() ?? ''
  if (name === 'dockerfile') return 'Docker'
  if (name === 'makefile') return 'Make'
  const ext = name.includes('.') ? name.split('.').pop()! : ''
  return LANG[ext] ?? null
}

export const STOPWORDS = new Set(
  `about above after again also always another anything around because been before being below between both
  could did does doing done down each else even ever every first from further give going gonna good have
  having here hers herself himself into itself just know like look looks made make makes many maybe more most
  much must myself need needs okay once only other ours ourselves over own really right same said says should
  show some something still such sure take than that thats that's their theirs them themselves then there
  these they thing things think this those through under until upon very want wants wanna well were what
  when where which while will with within without would yeah your yours yourself yourselves can't don't
  doesn't didn't it's i'm i've you're we're let's isn't aren't won't wasn't also okay please thanks thank
  again sorry check file files code work works working using used use the and for not but you are all any
  was its our out who get got how now new way may let lets see try one two can ok its
  bro dude bruh nope wrong redo retry`
    .split(/\s+/)
    .filter(Boolean),
)
