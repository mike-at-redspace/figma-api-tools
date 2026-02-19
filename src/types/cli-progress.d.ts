declare module "cli-progress" {
  export class SingleBar {
    constructor(
      options?: {
        format?: string;
        barCompleteChar?: string;
        barIncompleteChar?: string;
      },
      preset?: object,
    );
    start(total: number, startValue: number): void;
    update(current: number, payload?: object): void;
    stop(): void;
  }
}
