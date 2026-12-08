/* eslint-disable @typescript-eslint/no-explicit-any */
import { Compiler } from './compiler';
import { ConstantFunctionProvider } from './constant-function-provider';
import { ExpressionFunction } from './expression-function';
import { ExpressionFunctionProvider, ExpressionLanguage } from './expression-language';
import { Lexer } from './lexer';
import { Parser } from './parser';

const getEvaluateData = (): (string | Record<string, any> | number | null | boolean)[][] => {
  return [
    ['1.0', {}, 1, null],
    ['1 + 1', {}, 2, null],
    ['2 ** 3', {}, 8, null],
    ['a > 0', { a: 1 }, true, null],
    ['a >= 0', { a: 1 }, true, null],
    ['a <= 0', { a: 1 }, false, null],
    ['a != 0', { a: 1 }, true, null],
    ['a == 1', { a: 1 }, true, null],
    ['a === 1', { a: 1 }, true, null],
    ['a !== 1', { a: 1 }, false, null],
    [
      'foo.getFirst() + bar.getSecond()',
      {
        foo: { getFirst: (): number => 7 },
        bar: { getSecond: (): number => 100 },
      },
      107,
      null,
    ],
    [
      '(foo.getFirst() + bar.getSecond()) / foo.second',
      {
        foo: { second: 4, getFirst: (): number => 7 },
        bar: { getSecond: (): number => 9 },
      },
      4,
      null,
    ],
    [
      'foo.getFirst() + bar.getSecond() / foo.second',
      {
        foo: {
          second: 4,
          getFirst: (): number => {
            return 7;
          },
        },
        bar: {
          getSecond: (): number => {
            return 8;
          },
        },
      },
      9,
      null,
    ],
    [
      '(foo.getFirst() + bar.getSecond() / foo.second) + bar.first[3]',
      {
        foo: {
          getFirst: (): number => {
            return 7;
          },
          second: 4,
        },
        bar: {
          first: [1, 2, 3, 4, 5],
          getSecond: (): number => {
            return 8;
          },
        },
      },
      13,
      null,
    ],
    [
      'b.myMethod(a[1])',
      {
        a: ['one', 'two', 'three'],
        b: {
          myProperty: 'foo',
          myMethod: (word: string): string => {
            return 'bar ' + word;
          },
        },
      },
      'bar two',
      null,
    ],
    [
      'a[2] === "three" and b.myMethod(a[1]) === "bar two" and (b.myProperty == "foo" or b["myProperty"] == "foo") and b["property with spaces and &*()*%$##@% characters"] == "fun"',
      {
        a: ['one', 'two', 'three'],
        b: {
          myProperty: 'foo',
          myMethod: (word: string): string => {
            return 'bar ' + word;
          },
          ['property with spaces and &*()*%$##@% characters']: 'fun',
        },
      },
      true,
      null,
    ],
    [
      'a and !b',
      {
        a: true,
        b: false,
      },
      true,
      null,
    ],
    [
      'a in b',
      {
        a: 'Dogs',
        b: ['Cats', 'Dogs'],
      },
      true,
      null,
    ],
    [
      'a in outputs["typesOfAnimalsAllowed"]',
      {
        a: 'Dogs',
        outputs: {
          typesOfAnimalsAllowed: ['Dogs', 'Other'],
        },
      },
      true,
      null,
    ],
    [
      '"Other" in inputs["typesOfAnimalsAllowed"]',
      {
        inputs: {
          typesOfAnimalsAllowed: ['Dogs', 'Other'],
        },
      },
      true,
    ],
    [
      'a not in b',
      {
        a: 'Dogs',
        b: ['Cats', 'Bags'],
      },
      true,
      null,
    ],
  ];
};

describe('ExpressionLanguage', () => {
  let expressionLanguage!: ExpressionLanguage;

  beforeEach(() => {
    expressionLanguage = new ExpressionLanguage();
  });

  test('should evaluate short-circuit expressions correctly', () => {
    const object = {
      foo: (): any => {
        throw new Error('This method should not be called due to short circuiting.');
      },
    };

    const shortCircuits = [
      ['false && object.foo()', { object }, false],
      ['false and object.foo()', { object }, false],
      ['true || object.foo()', { object }, true],
      ['true or object.foo()', { object }, true],
    ];

    shortCircuits.forEach(([expression, variables, expectedResult]) => {
      const result = expressionLanguage.evaluate(expression as string, variables as Record<string, any>);
      expect(result).toBe(expectedResult);
    });
  });

  test('should compile short-circuit expressions correctly', () => {
    const shortCircuits = [
      ['false && foo', [{ foo: 'foo' }], false],
      ['false and foo', [{ foo: 'foo' }], false],
      ['true || foo', [{ foo: 'foo' }], true],
      ['true or foo', [{ foo: 'foo' }], true],
    ];

    shortCircuits.forEach(([expression, variables, expectedResult]) => {
      const compiled = expressionLanguage.compile(expression as string, variables as Record<string, string>[]);
      const varNames = Object.keys((variables as Record<string, string>[])[0] || {});
      const varValues = varNames.map((name) => (variables as Record<string, string>[])[0][name]);
      const func = new Function(...varNames, 'return ' + compiled);
      const result = func(...varValues);
      expect(result).toBe(expectedResult);
    });
  });

  test('should cache for overridden variable names', () => {
    const expression = 'a + b';
    expressionLanguage.evaluate(expression, { a: 1, b: 1 });
    const result = expressionLanguage.compile(expression, ['a', { B: 'b' }]);
    expect(result).toBe('(a + B)');
  });

  test('should use cache when parsing the same expression multiple times', () => {
    const expression = 'min(a, b)';
    const names = ['a', 'b'];
    const firstParse = expressionLanguage.parse(expression, names);
    expect(expressionLanguage.cache.size).toBe(1);
    const secondParse = expressionLanguage.parse(expression, names);
    expect(firstParse).toBe(secondParse);
    expect(expressionLanguage.cache.size).toBe(1);
  });

  test('should not use cache for different expressions', () => {
    const expression1 = 'min(a, b)';
    const expression2 = 'max(a, b)';
    const names = ['a', 'b'];
    const firstParse = expressionLanguage.parse(expression1, names);
    const secondParse = expressionLanguage.parse(expression2, names);
    expect(firstParse).not.toBe(secondParse);
    expect(expressionLanguage.cache.size).toBe(2);
  });

  test('should not reuse cached parses with different parser flags', () => {
    const expression = 'unknown + 1';

    expect(() => expressionLanguage.parse(expression, [], Parser.IGNORE_UNKNOWN_VARIABLES)).not.toThrow();
    expect(() => expressionLanguage.parse(expression, [])).toThrow('Variable "unknown" is not valid');
    expect(expressionLanguage.cache.size).toBe(1);
  });

  test('should handle strict equality expressions', () => {
    const expression = '123 === a';
    const result = expressionLanguage.compile(expression, ['a']);
    expect(result).toBe('(123 === a)');
  });

  test('should throw an error for bad callable methods', () => {
    expect(() => {
      expressionLanguage.evaluate('foo.myfunction()', { foo: {} });
    }).toThrow('Unable to call method "myfunction" of object "object".');
  });

  test('should evaluate null-safe array access', () => {
    expect(expressionLanguage.evaluate('foo?.[0]', { foo: null })).toBeNull();
    expect(expressionLanguage.evaluate('foo?.[0]', { foo: ['bar'] })).toBe('bar');
    expect(expressionLanguage.evaluate('foo?.[0].bar', { foo: null })).toBeNull();
  });

  test('should compile null-safe array access', () => {
    const result = expressionLanguage.compile('foo?.[0]', ['foo']);
    expect(result).toBe('foo?.[0]');
  });

  test('should evaluate valid expressions', () => {
    getEvaluateData().forEach(([expression, values, expectedOutcome, provider]) => {
      if (provider) {
        expressionLanguage.registerProvider(provider as ExpressionFunctionProvider);
      }
      const result = expressionLanguage.evaluate(expression as string, values as Record<string, any>);
      if (expectedOutcome !== null && typeof expectedOutcome === 'object') {
        expect(result).toEqual(expectedOutcome);
      } else {
        expect(result).toBe(expectedOutcome);
      }
    });
  });

  test('should evaluate isset() correctly', () => {
    expect(expressionLanguage.evaluate('isset()')).toBe(false);
    expect(expressionLanguage.evaluate('isset(val)', { val: 'hello' })).toBe(true);
    expect(expressionLanguage.evaluate('isset(val)', { val: 0 })).toBe(true);
    expect(expressionLanguage.evaluate('isset(val)', { val: false })).toBe(true);
    expect(expressionLanguage.evaluate('isset(val)', { val: null })).toBe(false);
    expect(expressionLanguage.evaluate('isset(val)', { val: undefined })).toBe(false);
  });

  test('should evaluate now() as the current timestamp', () => {
    const before = Date.now();
    const result = expressionLanguage.evaluate('now()');
    const after = Date.now();

    expect(result).toBeGreaterThanOrEqual(before);
    expect(result).toBeLessThanOrEqual(after);
  });

  test('should preserve regular expression escapes in string literals', () => {
    expect(expressionLanguage.evaluate("'2026-07' matches '/^\\d{4}-\\d{2}$/'")).toBe(true);
  });

  test('should concatenate values as strings with ~', () => {
    expect(expressionLanguage.evaluate('"foo" ~ "bar"')).toBe('foobar');
    expect(expressionLanguage.evaluate('1 ~ 2')).toBe('12');
    expect(expressionLanguage.evaluate('"v=" ~ value', { value: true })).toBe('v=true');
    expect(expressionLanguage.evaluate('"v=" ~ value', { value: false })).toBe('v=false');
    expect(expressionLanguage.evaluate('"v=" ~ value', { value: null })).toBe('v=null');
  });

  test('should compile isset() correctly', () => {
    expect(expressionLanguage.compile('isset()', [])).toBe('false');
    expect(expressionLanguage.compile('isset(val)', ['val'])).toBe('(val != null)');
  });

  test('should evaluate isset() with multiple arguments', () => {
    expect(expressionLanguage.evaluate('isset(a, b)', { a: 1, b: 2 })).toBe(true);
    expect(expressionLanguage.evaluate('isset(a, b)', { a: 1, b: null })).toBe(false);
  });

  test('should compile isset() with multiple arguments', () => {
    expect(expressionLanguage.compile('isset(a, b)', ['a', 'b'])).toBe('(a != null) && (b != null)');
  });

  test('should initialize with providers and register their functions', () => {
    const provider = {
      getFunctions: (): ExpressionFunction[] => [
        ExpressionFunction.fromJs(
          'CUSTOM_FN',
          (x: string) => {
            return x;
          },
          'my_custom_fn'
        ),
      ],
    };
    const containedExpressionLanguage = new ExpressionLanguage(undefined, [provider]);
    expect(Object.keys(containedExpressionLanguage['functions'])).toContain('my_custom_fn');
  });

  test('should ignore unknown variables when IGNORE_UNKNOWN_VARIABLES flag is used', () => {
    expect(() => expressionLanguage.lint('unknown_var + 1', [], Parser.IGNORE_UNKNOWN_VARIABLES)).not.toThrow();
  });

  test('should throw error when registering after parser is created', () => {
    expressionLanguage.parse('1+1', ['a']);
    expect(() =>
      expressionLanguage.register(
        'foo',
        new ExpressionFunction(
          'foo',
          (y: string) => {
            return y;
          },
          (w: string) => {
            return w;
          }
        )
      )
    ).toThrow('Registering functions after calling evaluate(), compile() or parse() is not supported.');
  });

  test('should getLexer, getParser, getCompiler', () => {
    expect(expressionLanguage['getLexer']()).toBeInstanceOf(Lexer);
    expect(expressionLanguage['getParser']()).toBeInstanceOf(Parser);
    expect(expressionLanguage['getCompiler']()).toBeInstanceOf(Compiler);
  });

  test('should register default functions', () => {
    expect(Object.keys(expressionLanguage['functions'])).toEqual(expect.arrayContaining(['min', 'max', 'now']));
  });

  test('should return ParsedExpression instance directly from parse', () => {
    const parsed = expressionLanguage.parse('1+1', []);
    expect(expressionLanguage.parse(parsed, [])).toBe(parsed);
  });

  test('should return early from lint if expression is ParsedExpression', () => {
    const parsed = expressionLanguage.parse('1+1', []);
    expect(() => expressionLanguage.lint(parsed, ['a'])).not.toThrow();
  });

  test('should use cache when parsing with same names in different order', () => {
    const expression = 'a + b + c';
    const names1 = ['c', 'a', 'b'];
    const names2 = ['a', 'b', 'c'];
    const names3 = ['b', 'c', 'a'];

    const firstParse = expressionLanguage.parse(expression, names1);
    expect(expressionLanguage.cache.size).toBe(1);

    const secondParse = expressionLanguage.parse(expression, names2);
    expect(firstParse).toBe(secondParse);
    expect(expressionLanguage.cache.size).toBe(1);

    const thirdParse = expressionLanguage.parse(expression, names3);
    expect(firstParse).toBe(thirdParse);
    expect(expressionLanguage.cache.size).toBe(1);
  });

  test('should use cache when parsing with mixed types in different order', () => {
    const expression = 'a + b + c';
    const names1 = ['c', 'a', 'b'];
    const names2 = ['a', 'b', 'c'];
    const names3 = ['b', 'c', 'a'];

    const firstParse = expressionLanguage.parse(expression, names1);
    expect(expressionLanguage.cache.size).toBe(1);

    const secondParse = expressionLanguage.parse(expression, names2);
    expect(firstParse).toBe(secondParse);
    expect(expressionLanguage.cache.size).toBe(1);

    const thirdParse = expressionLanguage.parse(expression, names3);
    expect(firstParse).toBe(thirdParse);
    expect(expressionLanguage.cache.size).toBe(1);
  });

  test('should sort string names correctly using localeCompare in parse method', () => {
    // Create a simple test expression that uses string variable names
    const expression = '10 + 2 + 1';
    // Using string names to trigger the localeCompare sorting
    const names = ['10', '2', '1'];

    const parsed = expressionLanguage.parse(expression, names);
    expect(parsed).toBeDefined();
    expect(parsed.toString()).toBe(expression);

    // The cache key should be generated with sorted string values (1, 10, 2)
    expect(expressionLanguage.cache.size).toBe(1);

    // Test with the same expression but names in different order should use same cache
    const names2 = ['1', '10', '2'];
    const parsed2 = expressionLanguage.parse(expression, names2);
    expect(parsed).toBe(parsed2);
    expect(expressionLanguage.cache.size).toBe(1);
  });

  test('should handle mixed string sorting correctly with localeCompare', () => {
    const expression = '1 + 2 + 3';

    // Test mixed strings - these will be used for cache key generation
    const names1 = ['z', '10', 'a', '2'];
    const names2 = ['2', 'a', '10', 'z']; // Same names, different order

    const parsed1 = expressionLanguage.parse(expression, names1);
    const parsed2 = expressionLanguage.parse(expression, names2);

    // Should use the same cache entry since sorting should be consistent
    expect(parsed1).toBe(parsed2);
    expect(expressionLanguage.cache.size).toBe(1);
  });

  test('should handle special string characters with localeCompare', () => {
    const expression = '1 + 2 + 3';

    // Test strings with special characters that benefit from localeCompare
    const names1 = ['ä', 'a', 'ß'];
    const names2 = ['ß', 'a', 'ä']; // Same names, different order

    const parsed1 = expressionLanguage.parse(expression, names1);
    const parsed2 = expressionLanguage.parse(expression, names2);

    // Should use the same cache entry
    expect(parsed1).toBe(parsed2);
    expect(expressionLanguage.cache.size).toBe(1);
  });

  test('should handle object names with non-string values in localeCompare', () => {
    const expression = 'ä + a + ß';
    // Use objects with non-string values to trigger string conversion
    const names1 = [{ ä: 1 }, { a: true }, { ß: null }];
    const names2 = [{ ß: null }, { a: true }, { ä: 1 }]; // Same names, different order

    const parsed1 = expressionLanguage.parse(expression, names1, Parser.IGNORE_UNKNOWN_VARIABLES);
    const parsed2 = expressionLanguage.parse(expression, names2, Parser.IGNORE_UNKNOWN_VARIABLES);

    // Should use the same cache entry
    expect(parsed1).toBe(parsed2);
    expect(expressionLanguage.cache.size).toBe(1);
  });

  test('should generate consistent cache keys for expressions containing ~ operator', () => {
    const expression = 'first ~ last';
    expressionLanguage.evaluate(expression, { first: 'John', last: 'Doe' });
    expect(expressionLanguage.cache.size).toBe(1);
    expressionLanguage.evaluate(expression, { first: 'Jane', last: 'Smith' });
    expect(expressionLanguage.cache.size).toBe(1);
  });

  test('should generate distinct cache keys for different expressions with special characters', () => {
    expressionLanguage.evaluate('a ~ b', { a: 'x', b: 'y' });
    expressionLanguage.evaluate('a ~ c', { a: 'x', c: 'z' });
    expect(expressionLanguage.cache.size).toBe(2);
  });

  test('should generate consistent cache keys regardless of variable name order when expression has special chars', () => {
    const expression = 'x ~ y';
    const parsed1 = expressionLanguage.parse(expression, ['x', 'y']);
    const parsed2 = expressionLanguage.parse(expression, ['y', 'x']);
    expect(parsed1).toBe(parsed2);
  });

  describe('count() function', () => {
    test.each([
      ['count([])', {}, 0],
      ['count([1, 2, 3])', {}, 3],
      ['count({a: 1, b: 2})', {}, 2],
      ['count(list)', { list: Object.assign(Object.create(null), { a: 1 }) }, 1],
      ['count([[1, 2], {a: [3]}, 4])', {}, 3],
      ['count([[1, 2], {a: [3]}, 4], 1)', {}, 7],
    ])('should evaluate %s', (expression, values, expected) => {
      expect(expressionLanguage.evaluate(expression, values)).toBe(expected);
    });

    test.each([
      ['count(null)', {}, 'null'],
      ['count(1)', {}, 'number'],
      ['count("abc")', {}, 'string'],
      ['count(date)', { date: new Date() }, 'Date'],
      ['count(orphan)', { orphan: Object.create(Object.create(null)) }, 'object'],
    ])('should throw like PHP 8 for %s', (expression, values, type) => {
      expect(() => expressionLanguage.evaluate(expression, values)).toThrow(TypeError);
      expect(() => expressionLanguage.evaluate(expression, values)).toThrow(
        `count(): Argument #1 ($value) must be of type Countable|array, ${type} given`
      );
    });

    test('should not count a container again inside itself, like PHP', () => {
      const list: unknown[] = [1, 2];
      list.push(list);
      expect(expressionLanguage.evaluate('count(list)', { list })).toBe(3);
      expect(expressionLanguage.evaluate('count(list, 1)', { list })).toBe(3);
    });

    test('should count a container each time it appears', () => {
      expect(expressionLanguage.evaluate('count([a, a], 1)', { a: [1, 2] })).toBe(6);
    });

    test('should not read the values when counting non-recursively', () => {
      const hash = {
        get item(): never {
          throw new Error('read');
        },
      };
      expect(expressionLanguage.evaluate('count(hash)', { hash })).toBe(1);
    });

    test('should compile to a count() call', () => {
      expect(expressionLanguage.compile('count(list, 1)', ['list'])).toBe('count(list, 1)');
    });

    test('should be overridden by a provider', () => {
      const el = new ExpressionLanguage(null, [
        {
          getFunctions: (): ExpressionFunction[] => [
            new ExpressionFunction(
              'count',
              () => '42',
              () => 42
            ),
          ],
        },
      ]);
      expect(el.evaluate('count([1])')).toBe(42);
    });
  });

  describe('null-coalescing an attribute of a scalar', () => {
    test.each([
      ['foo.bar ?? "default"', { foo: 5 }, 'default'],
      ['foo.length ?? "default"', { foo: 'abc' }, 3],
      ['foo.bar ?? "default"', { foo: 'abc' }, 'default'],
      ['foo.bar.baz ?? "default"', { foo: { bar: 5 } }, 'default'],
      ['foo[0] ?? "default"', { foo: 5 }, 'default'],
      ['foo[0] ?? "default"', { foo: 'abc' }, 'a'],
    ])('should evaluate %s', (expression, values, expected) => {
      expect(expressionLanguage.evaluate(expression, values)).toBe(expected);
    });

    test.each([
      ['foo.bar ?? "d"', { foo: 5 }],
      ['foo.bar.baz ?? "d"', { foo: 5 }],
      ['foo.bar.baz ?? "d"', { foo: {} }],
      ['foo.bar.baz ?? "d"', { foo: { bar: { baz: 'x' } } }],
      ['foo.length ?? 0', { foo: 'abc' }],
      ['foo[0] ?? "d"', { foo: undefined }],
      ['foo[0][1] ?? "d"', { foo: [] }],
    ] as [string, Record<string, unknown>][])(
      'should compile %s to code that gives what evaluate() gives',
      (expression, values) => {
        const names = Object.keys(values);
        const code = expressionLanguage.compile(expression, names);
        const compiled = new Function(...names, `return ${code};`)(...Object.values(values));
        expect(compiled).toEqual(expressionLanguage.evaluate(expression, values));
      }
    );

    test('should still throw without ??', () => {
      expect(() => expressionLanguage.evaluate('foo.bar', { foo: 5 })).toThrow(
        'Unable to get property "bar" of non-object "foo".'
      );
    });
  });

  test('should convert the operand of a unary + to a number, like the compiled code', () => {
    expect(expressionLanguage.evaluate('+x', { x: '5' })).toBe(5);
    expect(new Function('x', `return ${expressionLanguage.compile('+x', ['x'])};`)('5')).toBe(5);
  });

  describe('enum() function', () => {
    beforeEach(() => {
      (globalThis as any).GenericEnum = {
        VALUE: { name: 'VALUE', number: 10 },
        NULL_VALUE: null,
        UNDEFINED_VALUE: undefined,
        INVALID_OBJECT: { value: 'something', data: 'test' },
        COMPLEX_OBJECT: { foo: 'bar', nested: { deep: 'value' } },
      };

      (globalThis as any).InputTypes = {
        TEXT: 'text',
        NUM: 1,
        DEV: true,
        PROD: false,
      };
    });

    afterEach(() => {
      delete (globalThis as any).GenericEnum;
      delete (globalThis as any).InputTypes;
    });

    test('should throw error for invalid enum name', () => {
      expect(() => expressionLanguage.evaluate('enum("GenericEnum.CASE")')).toThrow(
        'The string "GenericEnum.CASE" is not the name of a valid enum case.'
      );
    });

    test('should throw error for malformed enum string', () => {
      expect(() => expressionLanguage.evaluate('enum("NOT_AN_ENUM")')).toThrow(
        'The string "NOT_AN_ENUM" is not the name of a valid enum case.'
      );
    });

    test('should throw error for non-existent enum values', () => {
      expect(() => expressionLanguage.evaluate('enum("NON_EXISTENT_ENUM.VALUE")')).toThrow(
        'The string "NON_EXISTENT_ENUM.VALUE" is not the name of a valid enum case.'
      );
    });

    test('should work in complex expressions', () => {
      const result = expressionLanguage.evaluate('enum("GenericEnum.VALUE").number + 5');
      expect(result).toBe(15);
    });

    test('should support TypeScript-style enums (string, number, boolean)', () => {
      expect(expressionLanguage.evaluate('enum("InputTypes.TEXT")')).toBe('text');
      expect(expressionLanguage.evaluate('enum("InputTypes.NUM")')).toBe(1);
      expect(expressionLanguage.evaluate('enum("InputTypes.DEV")')).toBe(true);
      expect(expressionLanguage.evaluate('enum("InputTypes.PROD")')).toBe(false);
    });

    test('should compile enum expressions correctly', () => {
      const compiled = expressionLanguage.compile('enum("StatusEnum.ACTIVE")', []);
      expect(compiled).toContain('constant');
      expect(compiled).toContain('TypeError');
      expect(compiled).toMatch(/^\(function\(v\)/);
      expect(compiled).toContain('StatusEnum.ACTIVE');
    });

    test('should cover actual enum function parameter validation', () => {
      // Use reflection to access the actual enum function and test its evaluator directly
      const expressionLangAny = expressionLanguage as any;
      const enumFunction = expressionLangAny.functions.enum;
      const evaluator = enumFunction.getEvaluator();
      expect(() => evaluator({}, 123)).toThrow('enum() expects parameter 1 to be string');
      expect(() => evaluator({}, null)).toThrow('enum() expects parameter 1 to be string');
      expect(() => evaluator({}, '')).toThrow('enum() expects parameter 1 to be string');
    });

    test('should throw error for null/undefined enum values', () => {
      expect(() => expressionLanguage.evaluate('enum("GenericEnum.NULL_VALUE")')).toThrow(
        'The string "GenericEnum.NULL_VALUE" is not the name of a valid enum case.'
      );
      expect(() => expressionLanguage.evaluate('enum("GenericEnum.UNDEFINED_VALUE")')).toThrow(
        'The string "GenericEnum.UNDEFINED_VALUE" is not the name of a valid enum case.'
      );
    });

    test('should throw error for invalid object enums without name property', () => {
      expect(() => expressionLanguage.evaluate('enum("GenericEnum.INVALID_OBJECT")')).toThrow(
        'The string "GenericEnum.INVALID_OBJECT" is not the name of a valid enum case.'
      );
      expect(() => expressionLanguage.evaluate('enum("GenericEnum.COMPLEX_OBJECT")')).toThrow(
        'The string "GenericEnum.COMPLEX_OBJECT" is not the name of a valid enum case.'
      );
    });
  });

  describe('word operator boundary', () => {
    test('should evaluate "and" without space before parenthesis', () => {
      expect(expressionLanguage.evaluate('true and(false)', {})).toBe(false);
    });

    test('should evaluate "or" without space before parenthesis', () => {
      expect(expressionLanguage.evaluate('false or(true)', {})).toBe(true);
    });

    test('should evaluate "not" without space before parenthesis', () => {
      expect(expressionLanguage.evaluate('not(true)', {})).toBe(false);
    });

    test('should not treat "notable" as "not" operator', () => {
      expect(expressionLanguage.evaluate('notable', { notable: true })).toBe(true);
    });
  });

  describe('cached null-safe chains', () => {
    test('should not carry a short-circuit over to the next evaluation of the same expression', () => {
      expect(expressionLanguage.evaluate('foo?.bar.baz', { foo: null })).toBeNull();
      expect(() => expressionLanguage.evaluate('foo?.bar.baz', { foo: { bar: null } })).toThrow(
        'Unable to get property "baz" of non-object "foo?.bar".'
      );
      expect(expressionLanguage.evaluate('foo?.bar.baz', { foo: { bar: { baz: 1 } } })).toBe(1);
      expect(expressionLanguage.evaluate('foo?.bar.baz', { foo: null })).toBeNull();
    });

    test.each([
      ['foo?.bar.baz', { bar: null }, 'Unable to get property "baz" of non-object "foo?.bar".'],
      ['foo?.bar["baz"]', { bar: null }, 'Unable to get an item of non-array "foo?.bar".'],
      [
        'foo?.bar["baz"].qux.quux',
        { bar: { baz: null } },
        'Unable to get property "qux" of non-object "foo?.bar["baz"]".',
      ],
      ['foo?.[0].bar', [null], 'Unable to get property "bar" of non-object "foo?.[0]".'],
      ['foo?.bar.baz()', { bar: null }, 'Unable to call method "baz" of non-object "foo?.bar".'],
    ] as [string, unknown, string][])('should throw for %s when a later link is null', (expression, foo, message) => {
      expect(expressionLanguage.evaluate(expression, { foo: null })).toBeNull();
      expect(() => expressionLanguage.evaluate(expression, { foo })).toThrow(message);
    });
  });

  describe('hash keys', () => {
    test('should keep "__proto__" as an ordinary key', () => {
      const hash = expressionLanguage.evaluate('{"__proto__": {marker: 7}, safe: 1}');
      expect(Object.getPrototypeOf(hash)).toBe(Object.prototype);
      expect(Object.keys(hash)).toEqual(['__proto__', 'safe']);
      expect(Object.getOwnPropertyDescriptor(hash, '__proto__')?.value).toEqual({ marker: 7 });
      expect(hash.marker).toBeUndefined();
      expect(({} as Record<string, unknown>).marker).toBeUndefined();
    });

    test('should compile "__proto__" to an own property too', () => {
      const compiled = expressionLanguage.compile('{"__proto__": {marker: 7}, safe: 1}', []);
      expect(compiled).toBe('{["__proto__"]: {"marker": 7}, "safe": 1}');
      const hash = new Function(`return ${compiled}`)();
      expect(Object.getPrototypeOf(hash)).toBe(Object.prototype);
      expect(Object.getOwnPropertyDescriptor(hash, '__proto__')?.value).toEqual({ marker: 7 });
    });
  });

  describe('forbidden attributes', () => {
    afterEach(() => {
      for (const name of ['pwned', 'x']) {
        delete (Object.prototype as Record<string, unknown>)[name];
      }
    });

    test('should refuse __defineGetter__ on Object.prototype through __proto__', () => {
      expect(() =>
        expressionLanguage.evaluate('[].__proto__.__proto__.__defineGetter__("pwned", [].__proto__.toString)')
      ).toThrow('Accessing attribute "__proto__" is not allowed.');
      expect('pwned' in {}).toBe(false);
      expect(Object.getOwnPropertyDescriptor(Object.prototype, 'pwned')).toBeUndefined();
    });

    test('should refuse __defineSetter__ on Object.prototype through __proto__', () => {
      expect(() =>
        expressionLanguage.evaluate('[].__proto__.__proto__.__defineSetter__("x", [].__proto__.push)')
      ).toThrow('Accessing attribute "__proto__" is not allowed.');
      expect(Object.getOwnPropertyDescriptor(Object.prototype, 'x')).toBeUndefined();
    });

    test('should refuse them with a ConstantFunctionProvider registered', () => {
      const restricted = new ExpressionLanguage(null, [new ConstantFunctionProvider(['Math.PI'])]);
      expect(() =>
        restricted.evaluate('[].__proto__.__proto__.__defineGetter__("pwned", [].__proto__.toString)')
      ).toThrow('Accessing attribute "__proto__" is not allowed.');
      expect('pwned' in {}).toBe(false);
    });

    test.each([
      '__proto__',
      'constructor',
      'prototype',
      '__defineGetter__',
      '__defineSetter__',
      '__lookupGetter__',
      '__lookupSetter__',
    ])('should refuse %s as a property, a method, a key and a coerced key', (name) => {
      const message = `Accessing attribute "${name}" is not allowed.`;
      const values = { foo: { bar: 1 }, key: name };
      for (const expression of [
        `foo.${name}`,
        `foo?.${name}`,
        `foo.${name} ?? 1`,
        `foo.${name}("a")`,
        `foo["${name}"]`,
        `foo?.["${name}"]`,
        `foo["${name}"] ?? 1`,
        `foo[key]`,
        `foo[["${name}"]]`,
        `[]["${name}"]`,
      ]) {
        expect(() => expressionLanguage.evaluate(expression, values)).toThrow(message);
      }
    });

    test('should refuse them when compiling a property, a method or a constant key', () => {
      for (const expression of ['foo.__proto__', 'foo.__defineGetter__("a", foo.b)', 'foo["constructor"]']) {
        expect(() => expressionLanguage.compile(expression, ['foo'])).toThrow(
          /^Accessing attribute "\w+" is not allowed\.$/
        );
      }
    });

    test('should still short-circuit a null-safe key without evaluating it', () => {
      expect(expressionLanguage.evaluate('foo?.[bar.baz]', { foo: null, bar: null })).toBeNull();
    });

    test('should still read other properties, methods and keys', () => {
      const values = { foo: { bar: 'abc', list: [1, 2], proto_: 3, upper: (s: string): string => s.toUpperCase() } };
      expect(expressionLanguage.evaluate('foo.upper(foo.bar)', values)).toBe('ABC');
      expect(expressionLanguage.evaluate('foo.list.length', values)).toBe(2);
      expect(expressionLanguage.evaluate('foo["proto_"]', values)).toBe(3);
      expect(expressionLanguage.evaluate('foo.list[1]', values)).toBe(2);
      expect(expressionLanguage.compile('foo.upper(foo.bar)', ['foo'])).toBe('foo.upper(foo.bar)');
    });
  });

  describe('min() and max()', () => {
    test.each([
      ['min([3, 1, 2])', 1],
      ['max([3, 1, 2])', 3],
      ['min(3, 1, 2)', 1],
      ['max(3, 1, 2)', 3],
      ['min(list)', 1],
      ['max(list)', 3],
    ])('should accept an array of values like PHP: %s', (expression, expected) => {
      expect(expressionLanguage.evaluate(expression, { list: [3, 1, 2] })).toBe(expected);
    });

    test('should handle arrays too large to spread into Math.min()/Math.max()', () => {
      expect(expressionLanguage.evaluate('min(1..200000)')).toBe(1);
      expect(expressionLanguage.evaluate('max(1..200000)')).toBe(200000);
    });

    test.each([
      ['min()', TypeError, 'min() expects at least 1 argument, 0 given'],
      ['max()', TypeError, 'max() expects at least 1 argument, 0 given'],
      ['min([])', RangeError, 'min(): Argument #1 ($value) must contain at least one element'],
      ['max([])', RangeError, 'max(): Argument #1 ($value) must contain at least one element'],
      ['min(list)', RangeError, 'min(): Argument #1 ($value) must contain at least one element'],
    ])('should reject %s like PHP instead of returning an infinity', (expression, error, message) => {
      expect(() => expressionLanguage.evaluate(expression, { list: [] })).toThrow(error);
      expect(() => expressionLanguage.evaluate(expression, { list: [] })).toThrow(message);
    });
  });

  describe('range and in operators', () => {
    test.each([
      ['1..3', [1, 2, 3]],
      ['3..1', [3, 2, 1]],
      ['"1".."3"', [1, 2, 3]],
      ['"a".."c"', ['a', 'b', 'c']],
      ['1 in {a: 1}', true],
      ['2 not in {a: 1}', true],
      ['1 in [1, 2]', true],
    ])('should evaluate %s like PHP', (expression, expected) => {
      expect(expressionLanguage.evaluate(expression)).toEqual(expected);
    });
  });

  test('should not reorder the names array given to parse()', () => {
    const names = ['b', 'a'];
    expressionLanguage.parse('a + b', names);
    expect(names).toEqual(['b', 'a']);
  });

  test('should type the result of evaluate() as the evaluated value', () => {
    const sum: number = expressionLanguage.evaluate('1 + 2');
    const text: string = expressionLanguage.evaluate('"a" ~ "b"');
    const flag = expressionLanguage.evaluate<boolean>('a > 1', { a: 2 });
    expect(sum).toBe(3);
    expect(text).toBe('ab');
    expect(flag).toBe(true);
  });
});
