// src/admin/admin.controller.ts
import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/auth.decorators.js';
import { AdminService } from './admin.service.js';
import { UpdateUserRoleDto } from './dto/update-user-role.dto.js';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller()
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('users')
  @ApiOperation({ summary: 'List all registered users (ADMIN only)' })
  listUsers() {
    return this.adminService.listUsers();
  }

  @Patch('users/:id/role')
  @ApiOperation({ summary: 'Update a user role (ADMIN only)' })
  updateUserRole(@Param('id') id: string, @Body() dto: UpdateUserRoleDto) {
    return this.adminService.updateUserRole(id, dto.role);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get system statistics (ADMIN only)' })
  getStats() {
    return this.adminService.getStats();
  }
}