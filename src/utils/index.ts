export type Identifier = string;

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly (infer U)[]
    ? readonly U[]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

export interface DisposableResource {
  dispose(): void;
}

export interface Clock {
  now(): Date;
}
