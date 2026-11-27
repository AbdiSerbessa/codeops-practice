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
  UploadedFile,
  UseInterceptors,
  UnprocessableEntityException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiBody, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/jwt.strategy.js';
import { ImageProcessorService } from '../media/image-processor.service.js';
import { STORAGE_SERVICE, type StorageService } from '../storage/storage.service.js';
import { StorageModule } from '../storage/storage.module.js';
import type { Multer } from 'multer';

export interface Restaurant {
  id: string;
  name: string;
  imageKey?: string;
  thumbnailKey?: string;
}

@Injectable()
export class RestaurantsRepository implements OnModuleInit {
  private readonly items = new Map<string, Restaurant>();

  onModuleInit(): void {
    this.items.set('rest-1', { id: 'rest-1', name: 'Addis Injera House' });
    this.items.set('rest-2', { id: 'rest-2', name: 'Bole Coffee & Kitchen' });
  }

  findById(id: string): Restaurant | undefined {
    return this.items.get(id);
  }

  save(restaurant: Restaurant): Restaurant {
    if (process.env.SIMULATE_DB_WRITE_FAILURE === 'true') {
      throw new Error('Simulated database write failure');
    }
    this.items.set(restaurant.id, restaurant);
    return restaurant;
  }
}

@ApiTags('Restaurants')
@ApiBearerAuth('bearer')
@Controller('restaurants')
export class RestaurantsController {
  constructor(
    private readonly restaurantsRepo: RestaurantsRepository,
    private readonly imageProcessor: ImageProcessorService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  private assertCanManageRestaurant(user: AuthenticatedUser | undefined, restaurantId: string): void {
    if (!user) {
      throw new ForbiddenException('Missing authenticated user');
    }
    if (user.roles.includes('admin')) {
      return;
    }
    if (user.roles.includes('staff') && user.restaurantId === restaurantId) {
      return;
    }
    throw new ForbiddenException('Not allowed to update this restaurant image');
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
  )  {
    this.assertCanManageRestaurant(req.user, id);

    const restaurant = this.restaurantsRepo.findById(id);
    if (!restaurant) {
      throw new NotFoundException(`Restaurant ${id} not found`);
    }

    if (!file?.buffer || file.size <= 0) {
      throw new UnprocessableEntityException('Image file is required');
    }

    const processed = await this.imageProcessor.processToWebpPair(file.buffer, 'restaurants');

    await this.storage.put(processed.imageKey, processed.mainBuffer, 'image/webp');
    await this.storage.put(processed.thumbnailKey, processed.thumbBuffer, 'image/webp');

    const previousImageKey = restaurant.imageKey;
    const previousThumbKey = restaurant.thumbnailKey;

    try {
      const updated = this.restaurantsRepo.save({
        ...restaurant,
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
  controllers: [RestaurantsController],
  providers: [RestaurantsRepository, ImageProcessorService],
  exports: [RestaurantsRepository],
})
export class RestaurantsModule {}