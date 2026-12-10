// Os blocos e atributos são limitados para manter o custo de parsing previsível.
export function parseCsprojPackages(content) {
  const result = [];
  for (const match of content.matchAll(/<PackageReference\b([^>]{0,2000})>/g)) {
    const attributes = match[1];
    const name = attributes.match(/\bInclude="([^"]{1,500})"/)?.[1];
    const version = attributes.match(/\bVersion="([^"]{1,500})"/)?.[1]
      || content.slice(match.index + match[0].length, match.index + match[0].length + 2000)
        .match(/^\s*<Version>([^<]{1,500})<\/Version>/)?.[1];
    if (name && version && !version.includes('$(')) result.push({ name, version });
  }
  return result;
}

export function parsePomDependencies(content) {
  const result = [];
  for (const section of content.split('</dependency>').slice(0, -1)) {
    const start = section.lastIndexOf('<dependency>');
    if (start < 0 || section.length - start > 4000) continue;
    const block = section.slice(start);
    const group = block.match(/<groupId>([^<]{1,500})<\/groupId>/)?.[1];
    const artifact = block.match(/<artifactId>([^<]{1,500})<\/artifactId>/)?.[1];
    const version = block.match(/<version>([^<]{1,500})<\/version>/)?.[1];
    if (group && artifact && version && !version.includes('${')) {
      result.push({ name: `${group}:${artifact}`, version });
    }
  }
  return result;
}
