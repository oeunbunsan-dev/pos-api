import { Elysia } from 'elysia';
import { authPlugin, requireDynamicPermission } from '@/common/plugins/auth.plugin';
import { errorResponses, jsonResponse } from '@/common/utils/openapi';
import { auditLogsService, buildAuditContext } from '@/modules/audit-logs/audit-logs.service';
import {
  bulkDeleteEmployeesSchema,
  createEmployeeSchema,
  employeeIdParamSchema,
  listEmployeesQuerySchema,
  updateEmployeeSchema,
  updateEmployeeStatusSchema,
} from './employees.schema';
import { employeesService } from './employees.service';

const sampleEmployee = {
  id: '550e8400-e29b-41d4-a716-446655440060',
  personId: 2,
  name: 'សុខ ដារ៉ា (Sok Dara)',
  username: 'sokdara',
  email: 'manager@pos.local',
  phoneNumber: '012 888 002',
  role: 'manager',
  location: 'Phnom Penh',
  avatarUrl: null,
  active: true,
  permissions: ['sales', 'items', 'customers', 'suppliers', 'receiving', 'reports'],
  createdAt: '2026-12-04T09:00:00.000Z',
  updatedAt: '2026-12-04T09:00:00.000Z',
};

export const employeesController = new Elysia({
  prefix: '/employees',
  tags: ['Employees'],
})
  .use(authPlugin)
  .get(
    '/',
    async ({ query, currentUser }) => {
      await requireDynamicPermission(currentUser, 'employees', 'view');
      const { items, meta } = await employeesService.list(query);
      return { data: items, meta };
    },
    {
      query: listEmployeesQuerySchema,
      detail: {
        summary: 'List employees with search, role filter, and pagination',
        description: 'Requires `employees` permission or `admin` role. Never returns `passwordHash`.',
        responses: {
          200: jsonResponse('Paginated employee list', {
            data: [sampleEmployee],
            meta: { total: 4, page: 1, limit: 8, totalPages: 1 },
          }),
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .get(
    '/:id',
    async ({ params, currentUser }) => {
      await requireDynamicPermission(currentUser, 'employees', 'view');
      const employee = await employeesService.getById(params.id);
      return { data: employee };
    },
    {
      params: employeeIdParamSchema,
      detail: {
        summary: 'Get employee by ID',
        description: 'Requires `employees` permission or `admin` role.',
        responses: {
          200: jsonResponse('Employee record', { data: sampleEmployee }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .post(
    '/',
    async ({ body, currentUser, request, set }) => {
      const actor = await requireDynamicPermission(currentUser, 'employees', 'create');
      const employee = await employeesService.create(body);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'employee.create',
        entityType: 'employee',
        entityId: employee.id,
        summary: `Created employee "${employee.name}" (${employee.role})`,
        after: {
          name: employee.name,
          username: employee.username,
          email: employee.email,
          role: employee.role,
          location: employee.location,
          active: employee.active,
          permissions: employee.permissions,
        },
      });
      set.status = 201;
      return { message: 'Employee created', data: employee };
    },
    {
      body: createEmployeeSchema,
      detail: {
        summary: 'Create a new employee account',
        description: 'Requires `employees` permission or `admin` role.',
        responses: {
          201: jsonResponse('Employee created', {
            message: 'Employee created',
            data: sampleEmployee,
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          409: errorResponses[409],
        },
      },
    },
  )
  .post(
    '/bulk-delete',
    async ({ body, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'employees', 'delete');
      const result = await employeesService.bulkRemove(body.ids, actor.sub);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'employee.bulk_delete',
        entityType: 'employee',
        summary: `Bulk deleted ${result.deletedCount} employee(s)`,
        before: { ids: result.ids },
      });
      return { message: 'Employees deleted', data: result };
    },
    {
      body: bulkDeleteEmployeesSchema,
      detail: {
        summary: 'Bulk delete employees by IDs',
        description: 'Requires `employees` permission or `admin` role. Prevents self-deletion.',
        responses: {
          200: jsonResponse('Employees deleted', {
            message: 'Employees deleted',
            data: { deletedCount: 1, ids: [sampleEmployee.id] },
          }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
        },
      },
    },
  )
  .patch(
    '/:id/status',
    async ({ params, body, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'employees', 'edit');
      const before = await employeesService.getById(params.id);
      const employee = await employeesService.setStatus(params.id, body.active, actor.sub);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'employee.status_update',
        entityType: 'employee',
        entityId: employee.id,
        summary: `${employee.active ? 'Activated' : 'Deactivated'} employee "${employee.name}"`,
        before: { active: before.active },
        after: { active: employee.active },
      });
      return { message: 'Employee status updated', data: employee };
    },
    {
      params: employeeIdParamSchema,
      body: updateEmployeeStatusSchema,
      detail: {
        summary: 'Activate or deactivate an employee account',
        description: 'Requires `employees` permission or `admin` role. Prevents self-deactivation.',
        responses: {
          200: jsonResponse('Employee status updated', {
            message: 'Employee status updated',
            data: { ...sampleEmployee, active: false },
          }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  )
  .patch(
    '/:id',
    async ({ params, body, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'employees', 'edit');
      const before = await employeesService.getById(params.id);
      const employee = await employeesService.update(params.id, body);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'employee.update',
        entityType: 'employee',
        entityId: employee.id,
        summary: `Updated employee "${employee.name}"`,
        before: {
          name: before.name,
          role: before.role,
          location: before.location,
          active: before.active,
          permissions: before.permissions,
        },
        after: {
          name: employee.name,
          role: employee.role,
          location: employee.location,
          active: employee.active,
          permissions: employee.permissions,
        },
      });
      return { message: 'Employee updated', data: employee };
    },
    {
      params: employeeIdParamSchema,
      body: updateEmployeeSchema,
      detail: {
        summary: 'Update employee details and permissions',
        description: 'Requires `employees` permission or `admin` role.',
        responses: {
          200: jsonResponse('Employee updated', {
            message: 'Employee updated',
            data: sampleEmployee,
          }),
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
          409: errorResponses[409],
        },
      },
    },
  )
  .delete(
    '/:id',
    async ({ params, currentUser, request }) => {
      const actor = await requireDynamicPermission(currentUser, 'employees', 'delete');
      const before = await employeesService.getById(params.id);
      await employeesService.remove(params.id, actor.sub);
      await auditLogsService.record({
        ...buildAuditContext(request, actor),
        action: 'employee.delete',
        entityType: 'employee',
        entityId: params.id,
        summary: `Deleted employee "${before.name}" (${before.role})`,
        before: {
          name: before.name,
          username: before.username,
          email: before.email,
          role: before.role,
        },
      });
      return { message: 'Employee deleted', data: { id: params.id } };
    },
    {
      params: employeeIdParamSchema,
      detail: {
        summary: 'Delete an employee',
        description: 'Requires `employees` permission or `admin` role. Prevents self-deletion.',
        responses: {
          200: jsonResponse('Employee deleted', {
            message: 'Employee deleted',
            data: { id: sampleEmployee.id },
          }),
          400: errorResponses[400],
          401: errorResponses[401],
          403: errorResponses[403],
          404: errorResponses[404],
        },
      },
    },
  );
