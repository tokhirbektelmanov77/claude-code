import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { DateTime } from 'luxon';
import { scheduleBreakSchema, scheduleExceptionSchema, workingHoursSchema } from '@barberflow/shared';
import { BusinessRoles, CurrentAuth, Membership, ReqIp } from '../common/decorators';
import type { AuthContext, MembershipContext } from '../common/request-context';
import { badRequest, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { assertBarberScope } from '../business/access';

class WorkingHoursDto extends createZodDto(workingHoursSchema) {}
class ExceptionDto extends createZodDto(scheduleExceptionSchema) {}
class BreakDto extends createZodDto(scheduleBreakSchema) {}

@ApiTags('schedule')
@Controller('businesses/:businessId/barbers/:barberId')
export class ScheduleController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private async barber(businessId: string, barberId: string, m: MembershipContext) {
    assertBarberScope(m, barberId);
    const b = await this.prisma.barber.findFirst({ where: { id: barberId, businessId } });
    if (!b) throw notFound('Barber');
    return b;
  }

  @Get('working-hours')
  @BusinessRoles()
  async getHours(@Param('businessId') businessId: string, @Param('barberId', ParseUUIDPipe) barberId: string, @Membership() m: MembershipContext) {
    await this.barber(businessId, barberId, m);
    return this.prisma.workingHours.findMany({ where: { barberId }, orderBy: [{ weekday: 'asc' }, { startMin: 'asc' }] });
  }

  /** Replaces the weekly template. Existing appointments are untouched. */
  @Put('working-hours')
  @BusinessRoles()
  async setHours(
    @Param('businessId') businessId: string, @Param('barberId', ParseUUIDPipe) barberId: string, @Body() body: WorkingHoursDto,
    @Membership() m: MembershipContext, @CurrentAuth() auth: AuthContext, @ReqIp() ip: string | null,
  ) {
    await this.barber(businessId, barberId, m);
    await this.prisma.$transaction([
      this.prisma.workingHours.deleteMany({ where: { barberId } }),
      this.prisma.workingHours.createMany({ data: body.intervals.map((i) => ({ ...i, barberId })) }),
    ]);
    await this.audit.log({ actorUserId: auth.user.id, businessId, action: 'schedule.hours.update', entityType: 'barber', entityId: barberId, data: { intervals: body.intervals.length }, ip });
    return this.prisma.workingHours.findMany({ where: { barberId }, orderBy: [{ weekday: 'asc' }, { startMin: 'asc' }] });
  }

  @Get('exceptions')
  @BusinessRoles()
  async exceptions(@Param('businessId') businessId: string, @Param('barberId', ParseUUIDPipe) barberId: string, @Membership() m: MembershipContext) {
    await this.barber(businessId, barberId, m);
    return this.prisma.scheduleException.findMany({
      where: { barberId, endsAt: { gt: new Date(Date.now() - 7 * 86400_000) } },
      orderBy: { startsAt: 'asc' },
    });
  }

  @Post('exceptions')
  @BusinessRoles()
  async addException(
    @Param('businessId') businessId: string, @Param('barberId', ParseUUIDPipe) barberId: string, @Body() body: ExceptionDto,
    @Membership() m: MembershipContext, @CurrentAuth() auth: AuthContext, @ReqIp() ip: string | null,
  ) {
    await this.barber(businessId, barberId, m);
    const startsAt = new Date(body.startsAt);
    const endsAt = new Date(body.endsAt);
    const exception = await this.prisma.scheduleException.create({
      data: { barberId, type: body.type, reason: body.reason, startsAt, endsAt, note: body.note, createdBy: auth.user.id },
    });
    // Existing bookings are not cancelled automatically; the UI warns so staff can move them.
    const affected = await this.prisma.appointment.count({
      where: { barberId, status: 'CONFIRMED', startsAt: { lt: endsAt }, blockedUntil: { gt: startsAt } },
    });
    await this.audit.log({ actorUserId: auth.user.id, businessId, action: 'schedule.exception.create', entityType: 'schedule_exception', entityId: exception.id, data: { type: body.type, reason: body.reason ?? null }, ip });
    return { ...exception, affectedAppointments: affected };
  }

  @Delete('exceptions/:id')
  @BusinessRoles()
  async removeException(
    @Param('businessId') businessId: string, @Param('barberId', ParseUUIDPipe) barberId: string, @Param('id', ParseUUIDPipe) id: string,
    @Membership() m: MembershipContext, @CurrentAuth() auth: AuthContext,
  ) {
    await this.barber(businessId, barberId, m);
    const res = await this.prisma.scheduleException.deleteMany({ where: { id, barberId } });
    if (!res.count) throw notFound('Exception');
    await this.audit.log({ actorUserId: auth.user.id, businessId, action: 'schedule.exception.delete', entityType: 'schedule_exception', entityId: id });
    return { ok: true };
  }

  // ---------- Recurring breaks (namaz, lunch…) ----------

  @Get('breaks')
  @BusinessRoles()
  async breaks(@Param('businessId') businessId: string, @Param('barberId', ParseUUIDPipe) barberId: string, @Membership() m: MembershipContext) {
    await this.barber(businessId, barberId, m);
    return this.prisma.scheduleBreak.findMany({ where: { barberId }, orderBy: [{ startMin: 'asc' }, { createdAt: 'asc' }] });
  }

  @Post('breaks')
  @BusinessRoles()
  async addBreak(
    @Param('businessId') businessId: string, @Param('barberId', ParseUUIDPipe) barberId: string, @Body() body: BreakDto,
    @Membership() m: MembershipContext, @CurrentAuth() auth: AuthContext, @ReqIp() ip: string | null,
  ) {
    const barber = await this.barber(businessId, barberId, m);
    const count = await this.prisma.scheduleBreak.count({ where: { barberId } });
    if (count >= 30) throw badRequest('TOO_MANY_BREAKS', 'Too many breaks');
    const created = await this.prisma.scheduleBreak.create({
      data: { barberId, weekdays: [...body.weekdays].sort(), startMin: body.startMin, endMin: body.endMin, reason: body.reason, note: body.note },
    });
    await this.audit.log({ actorUserId: auth.user.id, businessId, action: 'schedule.break.create', entityType: 'schedule_break', entityId: created.id, data: { reason: body.reason }, ip });
    return { ...created, affectedAppointments: await this.affectedByBreak(barber.businessId, barberId, body) };
  }

  @Put('breaks/:id')
  @BusinessRoles()
  async updateBreak(
    @Param('businessId') businessId: string, @Param('barberId', ParseUUIDPipe) barberId: string, @Param('id', ParseUUIDPipe) id: string,
    @Body() body: BreakDto, @Membership() m: MembershipContext, @CurrentAuth() auth: AuthContext,
  ) {
    const barber = await this.barber(businessId, barberId, m);
    const res = await this.prisma.scheduleBreak.updateMany({
      where: { id, barberId },
      data: { weekdays: [...body.weekdays].sort(), startMin: body.startMin, endMin: body.endMin, reason: body.reason, note: body.note ?? null },
    });
    if (!res.count) throw notFound('Break');
    await this.audit.log({ actorUserId: auth.user.id, businessId, action: 'schedule.break.update', entityType: 'schedule_break', entityId: id });
    const updated = await this.prisma.scheduleBreak.findUniqueOrThrow({ where: { id } });
    return { ...updated, affectedAppointments: await this.affectedByBreak(barber.businessId, barberId, body) };
  }

  @Delete('breaks/:id')
  @BusinessRoles()
  async removeBreak(
    @Param('businessId') businessId: string, @Param('barberId', ParseUUIDPipe) barberId: string, @Param('id', ParseUUIDPipe) id: string,
    @Membership() m: MembershipContext, @CurrentAuth() auth: AuthContext,
  ) {
    await this.barber(businessId, barberId, m);
    const res = await this.prisma.scheduleBreak.deleteMany({ where: { id, barberId } });
    if (!res.count) throw notFound('Break');
    await this.audit.log({ actorUserId: auth.user.id, businessId, action: 'schedule.break.delete', entityType: 'schedule_break', entityId: id });
    return { ok: true };
  }

  /**
   * Future confirmed bookings that fall into a recurring break. They are never cancelled
   * automatically: the barber decides (call the client, move or cancel).
   */
  private async affectedByBreak(businessId: string, barberId: string, br: { weekdays: number[]; startMin: number; endMin: number }) {
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { timezone: true } });
    const upcoming = await this.prisma.appointment.findMany({
      where: { barberId, status: 'CONFIRMED', startsAt: { gt: new Date() } },
      select: { startsAt: true, blockedUntil: true },
      take: 1000,
    });
    const days = new Set(br.weekdays);
    return upcoming.filter((a) => {
      const s = DateTime.fromJSDate(a.startsAt, { zone: business.timezone });
      const e = DateTime.fromJSDate(a.blockedUntil, { zone: business.timezone });
      if (!days.has(s.weekday)) return false;
      const sMin = s.hour * 60 + s.minute;
      const eMin = e.hasSame(s, 'day') ? e.hour * 60 + e.minute : 1440;
      return sMin < br.endMin && br.startMin < eMin;
    }).length;
  }
}
