import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as Joi from 'joi';
import { DatabaseService } from '../database/database.service';
import { rethrowDatabaseError } from '../common/database-errors';
import { parseIncludeDeleted, parseId, positiveId, validateBody } from '../common/validation';

const createSchema = Joi.object({
  organizationId: positiveId.required(),
  parentId: positiveId.allow(null).optional(),
  name: Joi.string().trim().min(1).max(200).required(),
  comment: Joi.string().max(5000).allow('', null).optional(),
}).required();

const updateSchema = Joi.object({
  organizationId: positiveId.optional(),
  parentId: positiveId.allow(null).optional(),
  name: Joi.string().trim().min(1).max(200).optional(),
  comment: Joi.string().max(5000).allow('', null).optional(),
})
  .min(1)
  .required();

interface DepartmentInput {
  organizationId?: string;
  parentId?: string | null;
  name?: string;
  comment?: string | null;
}

@Injectable()
export class DepartmentsService {
  constructor(private readonly db: DatabaseService) {}

  async findAll(
    search = '',
    organizationIdValue?: string,
    includeDeletedValue?: string,
  ) {
    const includeDeleted = parseIncludeDeleted(includeDeletedValue);
    const organizationId = organizationIdValue ? parseId(organizationIdValue) : null;
    const result = await this.db.query(
      `SELECT d.id, d.organization_id, d.parent_id, d.name, d.comment,
              d.created_at, d.updated_at, d.deleted_at,
              o.name AS organization_name, p.name AS parent_name
         FROM departments d
         JOIN organizations o ON o.id = d.organization_id
         LEFT JOIN departments p ON p.id = d.parent_id AND p.organization_id = d.organization_id
        WHERE ($1::boolean OR d.deleted_at IS NULL)
          AND ($2::bigint IS NULL OR d.organization_id = $2)
          AND ($3 = '' OR d.name ILIKE '%' || $3 || '%'
               OR o.name ILIKE '%' || $3 || '%'
               OR COALESCE(d.comment, '') ILIKE '%' || $3 || '%')
        ORDER BY lower(o.name), lower(COALESCE(p.name, '')), lower(d.name), d.id`,
      [includeDeleted, organizationId, search.trim()],
    );
    return result.rows;
  }

  async findOne(idValue: string) {
    const id = parseId(idValue);
    const result = await this.db.query(
      `SELECT d.id, d.organization_id, d.parent_id, d.name, d.comment,
              d.created_at, d.updated_at, d.deleted_at,
              o.name AS organization_name, p.name AS parent_name
         FROM departments d
         JOIN organizations o ON o.id = d.organization_id
         LEFT JOIN departments p ON p.id = d.parent_id AND p.organization_id = d.organization_id
        WHERE d.id = $1 AND d.deleted_at IS NULL`,
      [id],
    );
    if (!result.rowCount) throw new NotFoundException('Отдел не найден.');
    return result.rows[0];
  }

  private async ensureOrganization(organizationId: string): Promise<void> {
    const result = await this.db.query(
      'SELECT id FROM organizations WHERE id = $1 AND deleted_at IS NULL',
      [organizationId],
    );
    if (!result.rowCount) throw new ConflictException('Выбранная организация не найдена или удалена.');
  }

  private async ensureParent(
    parentId: string | null | undefined,
    organizationId: string,
    currentDepartmentId?: string,
  ): Promise<void> {
    if (!parentId) return;
    if (currentDepartmentId && parentId === currentDepartmentId) {
      throw new ConflictException('Отдел не может быть родителем самому себе.');
    }

    const parent = await this.db.query(
      `SELECT id, organization_id FROM departments
        WHERE id = $1 AND deleted_at IS NULL`,
      [parentId],
    );
    if (!parent.rowCount) throw new ConflictException('Родительский отдел не найден или удалён.');
    if (String(parent.rows[0].organization_id) !== organizationId) {
      throw new ConflictException('Родительский отдел должен относиться к той же организации.');
    }

    if (currentDepartmentId) {
      const cycle = await this.db.query(
        `WITH RECURSIVE ancestors AS (
           SELECT id, parent_id FROM departments WHERE id = $1 AND deleted_at IS NULL
           UNION ALL
           SELECT d.id, d.parent_id
             FROM departments d
             JOIN ancestors a ON d.id = a.parent_id
            WHERE d.deleted_at IS NULL
         )
         SELECT 1 FROM ancestors WHERE id = $2 LIMIT 1`,
        [parentId, currentDepartmentId],
      );
      if (cycle.rowCount) {
        throw new ConflictException('Нельзя назначить родителем дочерний отдел: возникнет циклическая связь.');
      }
    }
  }

  async create(payload: unknown) {
    const data = validateBody(createSchema, payload) as Required<Pick<DepartmentInput, 'organizationId' | 'name'>> & DepartmentInput;
    const organizationId = data.organizationId!;
    await this.ensureOrganization(organizationId);
    await this.ensureParent(data.parentId, organizationId);

    try {
      const result = await this.db.query(
        `INSERT INTO departments (organization_id, parent_id, name, comment)
         VALUES ($1, $2, $3, $4)
         RETURNING id, organization_id, parent_id, name, comment, created_at, updated_at, deleted_at`,
        [organizationId, data.parentId ?? null, data.name, data.comment?.trim() || null],
      );
      return result.rows[0];
    } catch (error) {
      rethrowDatabaseError(error);
    }
  }

  async update(idValue: string, payload: unknown) {
    const id = parseId(idValue);
    const data = validateBody(updateSchema, payload) as DepartmentInput;
    const current = await this.findOne(id);
    const organizationId = data.organizationId ?? String(current.organization_id);
    const parentId = Object.prototype.hasOwnProperty.call(data, 'parentId')
      ? data.parentId ?? null
      : current.parent_id === null ? null : String(current.parent_id);

    if (data.organizationId && data.organizationId !== String(current.organization_id)) {
      const children = await this.db.query(
        'SELECT 1 FROM departments WHERE parent_id = $1 LIMIT 1',
        [id],
      );
      if (children.rowCount) {
        throw new ConflictException('Нельзя переместить отдел в другую организацию, пока у него есть вложенные отделы.');
      }
    }

    await this.ensureOrganization(organizationId);
    await this.ensureParent(parentId, organizationId, id);

    try {
      const result = await this.db.query(
        `UPDATE departments
            SET organization_id = $2,
                parent_id = $3,
                name = COALESCE($4, name),
                comment = CASE WHEN $5::boolean THEN $6::text ELSE comment END,
                updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL
          RETURNING id, organization_id, parent_id, name, comment, created_at, updated_at, deleted_at`,
        [id, organizationId, parentId, data.name ?? null,
          Object.prototype.hasOwnProperty.call(data, 'comment'), data.comment?.trim() || null],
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
      'SELECT COUNT(*)::int AS count FROM departments WHERE parent_id = $1 AND deleted_at IS NULL',
      [id],
    );
    if (children.rows[0].count > 0) {
      throw new ConflictException('Сначала переместите или удалите вложенные отделы.');
    }
    const result = await this.db.query(
      `UPDATE departments SET deleted_at = now(), updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL
        RETURNING id, organization_id, name, deleted_at`,
      [id],
    );
    return result.rows[0];
  }

  async restore(idValue: string) {
    const id = parseId(idValue);
    const result = await this.db.query(
      `SELECT id, organization_id, parent_id FROM departments
        WHERE id = $1 AND deleted_at IS NOT NULL`,
      [id],
    );
    if (!result.rowCount) throw new NotFoundException('Удалённый отдел не найден.');
    const row = result.rows[0];
    await this.ensureOrganization(String(row.organization_id));
    await this.ensureParent(row.parent_id === null ? null : String(row.parent_id), String(row.organization_id), id);
    try {
      const restored = await this.db.query(
        `UPDATE departments SET deleted_at = NULL, updated_at = now()
          WHERE id = $1
          RETURNING id, organization_id, parent_id, name, comment, created_at, updated_at, deleted_at`,
        [id],
      );
      return restored.rows[0];
    } catch (error) {
      rethrowDatabaseError(error);
    }
  }
}
