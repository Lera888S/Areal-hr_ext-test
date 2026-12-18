import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as Joi from 'joi';
import { DatabaseService } from '../database/database.service';
import { rethrowDatabaseError } from '../common/database-errors';
import { parseIncludeDeleted, parseId, validateBody } from '../common/validation';

const createSchema = Joi.object({
  name: Joi.string().trim().min(1).max(200).required(),
  comment: Joi.string().max(5000).allow('', null).optional(),
}).required();

const updateSchema = Joi.object({
  name: Joi.string().trim().min(1).max(200).optional(),
  comment: Joi.string().max(5000).allow('', null).optional(),
})
  .min(1)
  .required();

@Injectable()
export class OrganizationsService {
  constructor(private readonly db: DatabaseService) {}

  async findAll(search = '', includeDeletedValue?: string) {
    const includeDeleted = parseIncludeDeleted(includeDeletedValue);
    const term = search.trim();
    const result = await this.db.query(
      `SELECT o.id, o.name, o.comment, o.created_at, o.updated_at, o.deleted_at,
              COUNT(d.id) FILTER (WHERE d.deleted_at IS NULL)::int AS active_departments_count
         FROM organizations o
         LEFT JOIN departments d ON d.organization_id = o.id
        WHERE ($1::boolean OR o.deleted_at IS NULL)
          AND ($2 = '' OR o.name ILIKE '%' || $2 || '%' OR COALESCE(o.comment, '') ILIKE '%' || $2 || '%')
        GROUP BY o.id
        ORDER BY lower(o.name), o.id`,
      [includeDeleted, term],
    );
    return result.rows;
  }

  async findOne(idValue: string) {
    const id = parseId(idValue);
    const result = await this.db.query(
      `SELECT id, name, comment, created_at, updated_at, deleted_at
         FROM organizations WHERE id = $1 AND deleted_at IS NULL`,
      [id],
    );
    if (!result.rowCount) throw new NotFoundException('Организация не найдена.');
    return result.rows[0];
  }

  async create(payload: unknown) {
    const data = validateBody(createSchema, payload) as { name: string; comment?: string | null };
    try {
      const result = await this.db.query(
        `INSERT INTO organizations (name, comment)
         VALUES ($1, $2)
         RETURNING id, name, comment, created_at, updated_at, deleted_at`,
        [data.name, data.comment?.trim() || null],
      );
      return result.rows[0];
    } catch (error) {
      rethrowDatabaseError(error);
    }
  }

  async update(idValue: string, payload: unknown) {
    const id = parseId(idValue);
    const data = validateBody(updateSchema, payload) as { name?: string; comment?: string | null };
    await this.findOne(id);
    try {
      const result = await this.db.query(
        `UPDATE organizations
            SET name = COALESCE($2, name),
                comment = CASE WHEN $3::boolean THEN $4::text ELSE comment END,
                updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL
          RETURNING id, name, comment, created_at, updated_at, deleted_at`,
        [id, data.name ?? null, Object.prototype.hasOwnProperty.call(data, 'comment'), data.comment?.trim() || null],
      );
      return result.rows[0];
    } catch (error) {
      rethrowDatabaseError(error);
    }
  }

  async softDelete(idValue: string) {
    const id = parseId(idValue);
    await this.findOne(id);
    const children = await this.db.query(
      `SELECT COUNT(*)::int AS count FROM departments
        WHERE organization_id = $1 AND deleted_at IS NULL`,
      [id],
    );
    if (children.rows[0].count > 0) {
      throw new ConflictException(
        'Сначала удалите активные отделы этой организации. Данные отделов не будут удалены автоматически.',
      );
    }
    const result = await this.db.query(
      `UPDATE organizations SET deleted_at = now(), updated_at = now()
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
        `UPDATE organizations SET deleted_at = NULL, updated_at = now()
          WHERE id = $1 AND deleted_at IS NOT NULL
          RETURNING id, name, comment, created_at, updated_at, deleted_at`,
        [id],
      );
      if (!result.rowCount) throw new NotFoundException('Удалённая организация не найдена.');
      return result.rows[0];
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      rethrowDatabaseError(error);
    }
  }
}
