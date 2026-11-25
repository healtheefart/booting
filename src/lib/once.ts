/** 처음 부를 때 한 번만 만들고 그 뒤에는 같은 값을 돌려준다(모듈 단일 인스턴스용). */
export function once<T>(factory: () => T): () => T {
  let made = false;
  let value: T;
  return () => {
    if (!made) {
      value = factory();
      made = true;
    }
    return value;
  };
}
