import { BadRequestException } from '@nestjs/common';
import * as Joi from 'joi';
import type { ObjectSchema } from 'joi';

export function validateBody<T>(schema: ObjectSchema<T>, value: unknown): T {
  const result = schema.validate(value, {
    abortEarly: false,
    convert: true,
    stripUnknown: false,
  });

  if (result.error) {
    throw new BadRequestException({
      message: 'Проверьте заполнение полей.',
      details: result.error.details.map((item) => ({
        field: item.path.join('.'),
        message: item.message,
      })),
    });
  }

  return result.value;
}

export function parseId(value: string): string {
  if (!/^\d+$/.test(value)) {
    throw new BadRequestException('Идентификатор должен быть положительным целым числом.');
  }
  const parsed = BigInt(value);
  if (parsed <= 0n || parsed > 9223372036854775807n) {
    throw new BadRequestException('Идентификатор должен быть положительным целым числом в диапазоне BIGINT.');
  }
  return value;
}

export function parseIncludeDeleted(value?: string): boolean {
  if (value === undefined || value === 'false') return false;
  if (value === 'true') return true;
  throw new BadRequestException('Параметр includeDeleted должен быть true или false.');
}

export const positiveId = Joi.string().pattern(/^\d+$/).custom((value, helpers) => {
  try {
    const parsed = BigInt(value);
    return parsed > 0n && parsed <= 9223372036854775807n ? value : helpers.error('any.invalid');
  } catch {
    return helpers.error('any.invalid');
  }
});
