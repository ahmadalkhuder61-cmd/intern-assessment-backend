import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Project, Task, User } from '../db/entities';
import { PageQuery, ProjectInput, TaskInput, TaskPatch } from './board.dto';

@Injectable()
export class BoardService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(Task) private readonly tasks: Repository<Task>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async project(ownerId: number, id: number) {
    const project = await this.projects.findOneBy({ id, ownerId });
    if (!project) throw new NotFoundException('Project unavailable');
    return project;
  }

  async writableProject(ownerId: number, id: number) {
    const project = await this.project(ownerId, id);
    if (project.archivedAt) throw new ForbiddenException('Archived projects are read-only');
    return project;
  }

  async archiveProject(ownerId: number, id: number) {
    const project = await this.project(ownerId, id);
    if (project.archivedAt) return project;
    project.archivedAt = new Date();
    return this.projects.save(project);
  }

  async restoreProject(ownerId: number, id: number) {
    const project = await this.project(ownerId, id);
    if (!project.archivedAt) return project;
    project.archivedAt = null;
    return this.projects.save(project);
  }

  async task(ownerId: number, id: number) {
    const task = await this.tasks.findOneBy({ id, project: { ownerId } });
    if (!task) throw new NotFoundException('Task unavailable');
    return task;
  }

  async listProjects(ownerId: number) {
    const projects = await this.projects.findBy({ ownerId });
    const result = [];
    for (const project of projects) {
      const tasks = await this.tasks.findBy({ projectId: project.id });
      result.push({ ...project, taskCount: tasks.length });
    }
    return result;
  }

  createProject(ownerId: number, dto: ProjectInput) {
    return this.projects.save({ ownerId, ...dto });
  }

  async updateProject(ownerId: number, id: number, dto: ProjectInput) {
    return this.projects.save(Object.assign(await this.writableProject(ownerId, id), dto));
  }

  async deleteProject(ownerId: number, id: number) {
    await this.projects.remove(await this.writableProject(ownerId, id));
  }

  async createTask(ownerId: number, dto: TaskInput) {
    await this.writableProject(ownerId, dto.projectId);
    if (dto.status !== undefined && dto.status !== 'todo') {
      throw new BadRequestException('Tasks must start in todo status');
    }
    return this.tasks.save({ ...dto, status: 'todo' });
  }

  async updateTask(ownerId: number, id: number, dto: TaskPatch) {
    const task = await this.task(ownerId, id);
    await this.writableProject(ownerId, task.projectId);
    if (dto.status !== undefined && dto.status !== task.status) {
      const nextStatusAllowed =
        (task.status === 'todo' && dto.status === 'in_progress') ||
        (task.status === 'in_progress' && dto.status === 'done');
      if (!nextStatusAllowed) throw new BadRequestException('Invalid task status transition');
    }
    if (dto.assigneeId !== undefined && dto.assigneeId !== null) {
      const employee = await this.users.findOneBy({ id: dto.assigneeId, role: 'employee' });
      if (!employee) throw new BadRequestException('Assignee must be an existing employee');
    }
    return this.tasks.save(Object.assign(task, dto));
  }

  async deleteTask(ownerId: number, id: number) {
    const task = await this.task(ownerId, id);
    await this.writableProject(ownerId, task.projectId);
    await this.tasks.remove(task);
  }

  async listTasks(ownerId: number, query: PageQuery, projectId?: number) {
    if (projectId !== undefined) await this.project(ownerId, projectId);
    const qb = this.tasks.createQueryBuilder('t')
      .innerJoin('t.project', 'p')
      .where('p.ownerId = :ownerId', { ownerId });
    if (projectId !== undefined) qb.andWhere('t.projectId = :projectId', { projectId });
    qb.andWhere(new Brackets(filter => {
      if (query.status) filter.where('t.status = :status', { status: query.status });
      if (query.search) filter.orWhere('t.title LIKE :term', { term: `%${query.search}%` });
    }));
    const [items, total] = await qb.orderBy('t.id', 'ASC')
      .skip((query.page - 1) * query.limit).take(query.limit).getManyAndCount();
    return { items, total, page: query.page, limit: query.limit };
  }
}
