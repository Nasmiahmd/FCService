import { Test, TestingModule } from '@nestjs/testing';
import { BaysService } from './bays.service';

describe('BaysService', () => {
  let service: BaysService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [BaysService],
    }).compile();

    service = module.get<BaysService>(BaysService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
