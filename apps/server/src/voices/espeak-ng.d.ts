declare module 'espeak-ng' {
  interface EspeakModule {
    FS: {
      writeFile(path: string, data: string): void;
      readFile(path: string, options: { encoding: 'utf8' }): string;
    };
  }
  interface EspeakOptions {
    arguments: string[];
    preRun?: ((module: EspeakModule) => void)[];
    print?: (text: string) => void;
    printErr?: (text: string) => void;
  }
  export default function ESpeakNg(options: EspeakOptions): Promise<EspeakModule>;
}
