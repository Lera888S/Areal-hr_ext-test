import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';

interface PostgresErrorLike {
  code?: string;
  constraint?: string;
  detail?: string;
  message?: string;
}

export function rethrowDatabaseError(error: unknown): never {
  const pgError = error as PostgresErrorLike;

  if (pgError?.code === '23505') {
    throw new ConflictException('Запись с таким названием уже существует.');
  }
  if (pgError?.code === '23503') {
    throw new ConflictException(
      'Нельзя выполнить операцию: запись связана с другими данными.',
    );
  }
  if (pgError?.code === '23514' || pgError?.code === '22P02') {
    throw new BadRequestException('Переданы некорректные данные.');
  }

  console.error('[database] Query failed:', pgError?.message ?? error);
  throw new InternalServerErrorException('Не удалось выполнить операцию с базой данных.');
}
