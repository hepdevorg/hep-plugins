// The part of TypeBox that the room tools use, as plain JSON Schema. Pi offers TypeBox to extensions under a name that
// changed between its versions, and an import it does not know would keep the whole plugin from loading.
type Schema = Record<string, unknown>;

const optional = new WeakSet<object>();

export const Type = {
  String: (options?: Schema): Schema => ({ type: "string", ...options }),
  Boolean: (options?: Schema): Schema => ({ type: "boolean", ...options }),
  Integer: (options?: Schema): Schema => ({ type: "integer", ...options }),
  Literal: (value: string): Schema => ({ type: "string", const: value }),
  Union: (anyOf: Schema[]): Schema => ({ anyOf }),
  Array: (items: Schema, options?: Schema): Schema => ({ type: "array", items, ...options }),
  Object: (properties: Record<string, Schema>, options?: Schema): Schema => ({
    type: "object", properties, required: Object.keys(properties).filter(name => !optional.has(properties[name])), ...options,
  }),
  Optional: (schema: Schema): Schema => { optional.add(schema); return schema; },
};
