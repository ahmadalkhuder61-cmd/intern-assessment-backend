import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { Actor, Identity } from '../auth/identity';
import { PageQuery, ProjectInput } from './board.dto';
import { BoardService } from './board.service';

@Controller('projects')
export class ProjectsController {
  constructor(private readonly board: BoardService) {}

  @Get()
  list(@Actor() user: Identity) {
    return this.board.listProjects(user.sub);
  }

  @Post()
  create(@Actor() user: Identity, @Body() dto: ProjectInput) {
    return this.board.createProject(user.sub, dto);
  }

  @Get(':id')
  get(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.board.project(user.sub, id);
  }

  @Post(':id/archive') @HttpCode(200)
  archive(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.board.archiveProject(user.sub, id);
  }

  @Post(':id/restore') @HttpCode(200)
  restore(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.board.restoreProject(user.sub, id);
  }

  @Patch(':id')
  update(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number, @Body() dto: ProjectInput) {
    return this.board.updateProject(user.sub, id, dto);
  }

  @Delete(':id') @HttpCode(204)
  remove(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.board.deleteProject(user.sub, id);
  }

  @Get(':id/tasks')
  tasks(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number, @Query() query: PageQuery) {
    return this.board.listTasks(user.sub, query, id);
  }
}
