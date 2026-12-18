import { Test, TestingModule } from '@nestjs/testing';
import { BaysController } from './bays.controller';
import { BaysService } from './bays.service';

describe('BaysController', () => {
  let controller: BaysController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BaysController],
      providers: [BaysService],
    }).compile();

    controller = module.get<BaysController>(BaysController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
