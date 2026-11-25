/**
 * pdfmake ships no type declarations (v0.3.x). Declare the two build entry
 * points this project imports so `tsc` can type-check the export layer instead
 * of failing with TS7016.
 */
declare module "pdfmake/build/pdfmake" {
  interface PdfMakeInstance {
    addVirtualFileSystem(vfs: Record<string, string>): void;
    addFonts(fonts: Record<string, Record<string, string>>): void;
    setFonts(fonts: unknown): void;
    createPdf(definition: unknown): {
      getBuffer(callback: (buffer: Buffer) => void): void;
    };
  }

  const pdfMake: PdfMakeInstance;
  export default pdfMake;
}

declare module "pdfmake/build/vfs_fonts" {
  const vfs: Record<string, string>;
  export default vfs;
}
