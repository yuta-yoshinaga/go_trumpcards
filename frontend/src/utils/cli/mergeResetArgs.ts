/** Merge parsed CLI arguments over the page's current reset arguments. */
export function mergeResetArgs<TArgs extends unknown[]>(base: TArgs, parsed: TArgs): TArgs {
  const mergeValue = (baseValue: unknown, parsedValue: unknown): unknown => {
    if (parsedValue === undefined) return cloneValue(baseValue);
    if (isPlainObject(baseValue) && isPlainObject(parsedValue)) {
      const result: Record<string, unknown> = {};
      for (const key of new Set([...Object.keys(baseValue), ...Object.keys(parsedValue)])) {
        result[key] = mergeValue(baseValue[key], parsedValue[key]);
      }
      return result;
    }
    return cloneValue(parsedValue);
  };

  const length = Math.max(base.length, parsed.length);
  return Array.from({ length }, (_, index) => mergeValue(base[index], parsed[index])) as TArgs;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneValue(item)]));
  }
  return value;
}
