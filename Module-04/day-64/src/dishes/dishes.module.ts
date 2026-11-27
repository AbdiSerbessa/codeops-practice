import {
  Controller,
  ForbiddenException,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  OnModuleInit,
  Param,
  Post,
  Req,
  UnprocessableEntityException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/jwt.strategy.js';
import { ImageProcessorService } from '../media/image-processor.service.js';
import { STORAGE_SERVICE, type StorageService } from '../storage/storage.service.js';
import { StorageModule } from '../storage/storage.module.js';

export interface Dish {
  id: string;
  restaurantId: string;
  name: string;
  imageKey?: string;
  thumbnailKey?: string;
}

@Injectable()
export class DishesRepository implements OnModuleInit {
  private readonly items = new Map<string, Dish>();

  onModuleInit(): void {
    this.items.set('dish-1', { id: 'dish-1', restaurantId: 'rest-1', name: 'Doro Wat' });
    this.items.set('dish-2', { id: 'dish-2', restaurantId: 'rest-2', name: 'Kitfo Special' });
  }

  findById(id: string): Dish | undefined {
    return this.items.get(id);
  }

  save(dish: Dish): Dish {
    if (process.env.SIMULATE_DB_WRITE_FAILURE === 'true') {
      throw new Error('Simulated database write failure');
    }
    this.items.set(dish.id, dish);
    return dish;
  }
}

@ApiTags('Dishes')
@ApiBearerAuth('bearer')
@Controller('dishes')
export class DishesController {
  constructor(
    private readonly dishesRepo: DishesRepository,
    private readonly imageProcessor: ImageProcessorService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  private assertCanManageDish(user: AuthenticatedUser | undefined, restaurantId: string): void {
    if (!user) {
      throw new ForbiddenException('Missing authenticated user');
    }
    if (user.roles.includes('admin')) {
      return;
    }
    if (user.roles.includes('staff') && user.restaurantId === restaurantId) {
      return;
    }
    throw new ForbiddenException('Not allowed to update this dish image');
  }

  @Post(':id/image')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  async uploadImage(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const dish = this.dishesRepo.findById(id);
    if (!dish) {
      throw new NotFoundException(`Dish ${id} not found`);
    }

    this.assertCanManageDish(req.user, dish.restaurantId);

    if (!file?.buffer || file.size <= 0) {
      throw new UnprocessableEntityException('Image file is required');
    }

    const processed = await this.imageProcessor.processToWebpPair(file.buffer, 'dishes');

    await this.storage.put(processed.imageKey, processed.mainBuffer, 'image/webp');
    await this.storage.put(processed.thumbnailKey, processed.thumbBuffer, 'image/webp');

    const previousImageKey = dish.imageKey;
    const previousThumbKey = dish.thumbnailKey;

    try {
      const updated = this.dishesRepo.save({
        ...dish,
        imageKey: processed.imageKey,
        thumbnailKey: processed.thumbnailKey,
      });

      if (previousImageKey) {
        await this.storage.delete(previousImageKey);
      }
      if (previousThumbKey) {
        await this.storage.delete(previousThumbKey);
      }

      return updated;
    } catch (err) {
      await this.storage.delete(processed.imageKey);
      await this.storage.delete(processed.thumbnailKey);
      throw err;
    }
  }
}

@Module({
  imports: [StorageModule],
  controllers: [DishesController],
  providers: [DishesRepository, ImageProcessorService],
  exports: [DishesRepository],
})
export class DishesModule {}