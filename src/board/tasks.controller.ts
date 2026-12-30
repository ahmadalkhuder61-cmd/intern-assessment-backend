import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { Actor, Identity } from '../auth/identity';
import { PageQuery, TaskInput, TaskPatch } from './board.dto';
import { BoardService } from './board.service';

@Controller('tasks')
export class TasksController {
  constructor(private readonly board: BoardService) {}

  @Get()
  list(@Actor() user: Identity, @Query() query: PageQuery) {
    return this.board.listTasks(user.sub, query);
  }

  @Post()
  create(@Actor() user: Identity, @Body() dto: TaskInput) {
    return this.board.createTask(user.sub, dto);
  }

  @Get(':id')
  get(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.board.task(user.sub, id);
  }

  @Patch(':id')
  update(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number, @Body() dto: TaskPatch) {
    return this.board.updateTask(user.sub, id, dto);
  }

  @Delete(':id') @HttpCode(204)
  remove(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.board.deleteTask(user.sub, id);
  }
}
