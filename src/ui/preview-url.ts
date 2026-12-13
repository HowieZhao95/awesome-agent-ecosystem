export function externalRawUrl(url: string) {
  return url.replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([^/]+)\/(.+)$/, 'https://raw.githubusercontent.com/$1/$2/$3');
}
