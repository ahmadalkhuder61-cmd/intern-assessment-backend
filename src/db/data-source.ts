import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { assertJwtSecretConfigured } from '../auth/jwt-secret';
import { db } from './config';

assertJwtSecretConfigured();

export default new DataSource({
  ...db,
  synchronize: false,
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
});
