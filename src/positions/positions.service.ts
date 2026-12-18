import { Injectable, NotFoundException } from '@nestjs/common';
import * as Joi from 'joi';
import { DatabaseService } from '../database/database.service';
import { rethrowDatabaseError } from '../common/database-errors';
import { parseIncludeDeleted, parseId, validateBody } from '../common/validation';

const createSchema = Joi.object({
  name: Joi.string().trim().min(1).max(200).required(),
}).required();

const updateSchema = Joi.object({
  name: Joi.string().trim().min(1).max(200).required(),
}).required();

@Injectable()
export class PositionsService {
  constructor(private readonly db: DatabaseService) {}

  async findAll(search = '', includeDeletedValue?: string) {
    const includeDeleted = parseIncludeDeleted(includeDeletedValue);
    const result = await this.db.query(
      `SELECT id, name, created_at, updated_at, deleted_at
         FROM positions
        WHERE ($1::boolean OR deleted_at IS NULL)
          AND ($2 = '' OR name ILIKE '%' || $2 || '%')
        ORDER BY lower(name), id`,
      [includeDeleted, search.trim()],
    );
    return result.rows;
  }

  async findOne(idValue: string) {
    const id = parseId(idValue);
    const result = await this.db.query(
      `SELECT id, name, created_at, updated_at, deleted_at
         FROM positions WHERE id = $1 AND deleted_at IS NULL`,
      [id],
    );
    if (!result.rowCount) throw new NotFoundException('Должность не найдена.');
    return result.rows[0];
  }

  async create(payload: unknown) {
    const data = validateBody(createSchema, payload) as { name: string };
    try {
      const result = await this.db.query(
        `INSERT INTO positions (name) VALUES ($1)
         RETURNING id, name, created_at, updated_at, deleted_at`,
        [data.name],
      );
      return result.rows[0];
    } catch (error) {
      rethrowDatabaseError(error);
    }
  }

  async update(idValue: string, payload: unknown) {
    const id = parseId(idValue);
    const data = validateBody(updateSchema, payload) as { name: string };
    await this.findOne(id);
    try {
      const result = await this.db.query(
        `UPDATE positions SET name = $2, updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL
          RETURNING id, name, created_at, updated_at, deleted_at`,
        [id, data.name],
      );
      return result.rows[0];
    } catch (error) {
      rethrowDatabaseError(error);
    }
  }

  async softDelete(idValue: string) {
    const id = parseId(idValue);
    await this.findOne(id);
    const result = await this.db.query(
      `UPDATE positions SET deleted_at = now(), updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL
        RETURNING id, name, deleted_at`,
      [id],
    );
    return result.rows[0];
  }

  async restore(idValue: string) {
    const id = parseId(idValue);
    try {
      const result = await this.db.query(
        `UPDATE positions SET deleted_at = NULL, updated_at = now()
          WHERE id = $1 AND deleted_at IS NOT NULL
          RETURNING id, name, created_at, updated_at, deleted_at`,
        [id],
      );
      if (!result.rowCount) throw new NotFoundException('Удалённая должность не найдена.');
      return result.rows[0];
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      rethrowDatabaseError(error);
    }
  }
}
