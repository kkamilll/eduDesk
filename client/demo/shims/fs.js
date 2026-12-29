// W demo nie ma dysku: baza jest w pamięci karty, a pliki strony podaje GitHub Pages.
export default { mkdirSync() {}, existsSync: () => false };
