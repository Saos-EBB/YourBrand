// Jest laedt die ESM-only NestJS-12-Pakete nur ab Node 24.9 (require(esm)); auf aelteren Versionen scheitern fast alle
// Suites mit ERR_REQUIRE_ESM. Die Laufzeit (node dist/main) braucht nur Node >= 22.12. Siehe README "Tests".
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 24 || (major === 24 && minor < 9)) {
  console.error(
    `Die Tests brauchen Node >= 24.9 (aktuell ${process.versions.node}). ` +
      'Mit nvm: "nvm use" im Ordner backend/ (.nvmrc).',
  );
  process.exit(1);
}
