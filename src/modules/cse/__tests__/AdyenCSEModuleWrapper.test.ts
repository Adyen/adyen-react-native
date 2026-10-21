import { describe, expect, test, jest, beforeEach } from '@jest/globals';

jest.mock('../../../specs/NativeAdyenCSE', () => ({
  __esModule: true,
  default: {
    encryptCard: jest.fn(),
    encryptBin: jest.fn(),
    validateCardNumber: jest.fn(),
    validateCardExpiryDate: jest.fn(),
    validateCardSecurityCode: jest.fn(),
  },
}));

import NativeAdyenCSE from '../../../specs/NativeAdyenCSE';
import { AdyenCSE } from '../AdyenCSEModule';
import { AdyenCSEWrapper } from '../AdyenCSEModuleWrapper';

/** Mock CSENativeModule */
function createMockCSEModule() {
  return {
    addListener: jest.fn(),
    removeListeners: jest.fn(),
    encryptCard: jest
      .fn<() => Promise<string>>()
      .mockResolvedValue(
        '{"encryptedCardNumber":"adyenjs_...","encryptedExpiryMonth":"adyenjs_...","encryptedExpiryYear":"adyenjs_...","encryptedSecurityCode":"adyenjs_..."}'
      ),
    encryptBin: jest
      .fn<() => Promise<string>>()
      .mockResolvedValue('adyenjs_bin_...'),
    validateCardNumber: jest
      .fn<() => Promise<boolean>>()
      .mockResolvedValue(true),
    validateCardExpiryDate: jest
      .fn<() => Promise<boolean>>()
      .mockResolvedValue(true),
    validateCardSecurityCode: jest
      .fn<() => Promise<boolean>>()
      .mockResolvedValue(true),
  } as any;
}

describe('AdyenCSEModuleWrapper', () => {
  let mockNativeModule: ReturnType<typeof createMockCSEModule>;

  beforeEach(() => {
    mockNativeModule = createMockCSEModule();
  });

  describe('encryptCard', () => {
    test('should call native module encryptCard with card and public key', async () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      const card = {
        number: '4111111111111111',
        expiryMonth: '03',
        expiryYear: '2030',
        cvv: '737',
      };
      const publicKey = 'test_public_key';

      await wrapper.encryptCard(card, publicKey);

      expect(mockNativeModule.encryptCard).toHaveBeenCalledWith(
        JSON.stringify(card),
        publicKey
      );
    });

    test('should return encrypted card data', async () => {
      const expectedResult = {
        encryptedCardNumber: 'adyenjs_card_number',
        encryptedExpiryMonth: 'adyenjs_expiry_month',
        encryptedExpiryYear: 'adyenjs_expiry_year',
        encryptedSecurityCode: 'adyenjs_cvc',
      };
      mockNativeModule.encryptCard.mockResolvedValue(
        JSON.stringify(expectedResult)
      );

      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      const result = await wrapper.encryptCard(
        {
          number: '4111111111111111',
          expiryMonth: '03',
          expiryYear: '2030',
          cvv: '737',
        },
        'public_key'
      );

      expect(result).toEqual(expectedResult);
    });

    test('should encrypt card without CVC', async () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      const card = {
        number: '5500000000000004',
        expiryMonth: '12',
        expiryYear: '2025',
      };

      await wrapper.encryptCard(card as any, 'key');

      expect(mockNativeModule.encryptCard).toHaveBeenCalledWith(
        JSON.stringify(card),
        'key'
      );
    });

    test('should propagate errors from native module', async () => {
      const error = new Error('Encryption failed');
      mockNativeModule.encryptCard.mockRejectedValue(error);

      const wrapper = new AdyenCSEWrapper(mockNativeModule);

      await expect(
        wrapper.encryptCard(
          { number: '1234', expiryMonth: '01', expiryYear: '2020', cvv: '123' },
          'key'
        )
      ).rejects.toThrow('Encryption failed');
    });
  });

  describe('encryptBin', () => {
    test('should call native module encryptBin with BIN and public key', async () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      const bin = '411111';
      const publicKey = 'test_public_key';

      await wrapper.encryptBin(bin, publicKey);

      expect(mockNativeModule.encryptBin).toHaveBeenCalledWith(bin, publicKey);
    });

    test('should return encrypted BIN', async () => {
      mockNativeModule.encryptBin.mockResolvedValue('adyenjs_encrypted_bin');

      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      const result = await wrapper.encryptBin('550000', 'public_key');

      expect(result).toBe('adyenjs_encrypted_bin');
    });

    test('should handle longer BIN (8 digits)', async () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      const bin = '41111111';

      await wrapper.encryptBin(bin, 'key');

      expect(mockNativeModule.encryptBin).toHaveBeenCalledWith(bin, 'key');
    });

    test('settles concurrent encryption calls independently in reverse order', async () => {
      let resolveFirst!: (value: string) => void;
      let resolveSecond!: (value: string) => void;
      mockNativeModule.encryptBin
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            })
        )
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveSecond = resolve;
            })
        );
      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      const first = wrapper.encryptBin('411111', 'first-key');
      const second = wrapper.encryptBin('550000', 'second-key');

      resolveSecond('second-encrypted-bin');
      await expect(second).resolves.toBe('second-encrypted-bin');
      resolveFirst('first-encrypted-bin');
      await expect(first).resolves.toBe('first-encrypted-bin');
    });

    test('should propagate errors from native module', async () => {
      const error = new Error('BIN encryption failed');
      mockNativeModule.encryptBin.mockRejectedValue(error);

      const wrapper = new AdyenCSEWrapper(mockNativeModule);

      await expect(wrapper.encryptBin('123456', 'key')).rejects.toThrow(
        'BIN encryption failed'
      );
    });
  });

  describe('AdyenCSEModule interface', () => {
    test('should implement encryptCard method', () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      expect(typeof wrapper.encryptCard).toBe('function');
    });

    test('should implement encryptBin method', () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      expect(typeof wrapper.encryptBin).toBe('function');
    });

    test('should implement validateCardNumber method', () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      expect(typeof wrapper.validateCardNumber).toBe('function');
    });

    test('should implement validateCardExpiryDate method', () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      expect(typeof wrapper.validateCardExpiryDate).toBe('function');
    });

    test('should implement validateCardSecurityCode method', () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);
      expect(typeof wrapper.validateCardSecurityCode).toBe('function');
    });
  });

  describe('validateCardNumber', () => {
    test('should call native module validateCardNumber with value and luhn check flag', async () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);

      await wrapper.validateCardNumber('4111111111111111', true);

      expect(mockNativeModule.validateCardNumber).toHaveBeenCalledWith(
        '4111111111111111',
        true
      );
    });

    test('should return validation result', async () => {
      mockNativeModule.validateCardNumber.mockResolvedValue(false);
      const wrapper = new AdyenCSEWrapper(mockNativeModule);

      const result = await wrapper.validateCardNumber('1234', true);

      expect(result).toBe(false);
    });
  });

  describe('validateCardExpiryDate', () => {
    test('should call native module validateCardExpiryDate with month and year', async () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);

      await wrapper.validateCardExpiryDate('03', '2030');

      expect(mockNativeModule.validateCardExpiryDate).toHaveBeenCalledWith(
        '03',
        '2030'
      );
    });

    test('should return validation result', async () => {
      mockNativeModule.validateCardExpiryDate.mockResolvedValue(false);
      const wrapper = new AdyenCSEWrapper(mockNativeModule);

      const result = await wrapper.validateCardExpiryDate('13', '2030');

      expect(result).toBe(false);
    });
  });

  describe('validateCardSecurityCode', () => {
    test('should call native module validateCardSecurityCode with code and optional brand', async () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);

      await wrapper.validateCardSecurityCode('737', 'visa');

      expect(mockNativeModule.validateCardSecurityCode).toHaveBeenCalledWith(
        '737',
        'visa'
      );
    });

    test('should call native module validateCardSecurityCode without brand', async () => {
      const wrapper = new AdyenCSEWrapper(mockNativeModule);

      await wrapper.validateCardSecurityCode('737');

      expect(mockNativeModule.validateCardSecurityCode).toHaveBeenCalledWith(
        '737',
        undefined
      );
    });

    test('should return validation result', async () => {
      mockNativeModule.validateCardSecurityCode.mockResolvedValue(false);
      const wrapper = new AdyenCSEWrapper(mockNativeModule);

      const result = await wrapper.validateCardSecurityCode('12');

      expect(result).toBe(false);
    });
  });
});

describe('AdyenCSE encrypt and validate parity with the retired device route', () => {
  const testCard = {
    number: '4111111111111111',
    expiryMonth: '03',
    expiryYear: '2030',
    cvv: '737',
  };
  const native = NativeAdyenCSE as unknown as ReturnType<
    typeof createMockCSEModule
  >;

  beforeEach(() => {
    jest.clearAllMocks();
    native.encryptCard.mockResolvedValue(
      JSON.stringify({
        number: 'adyenjs_number',
        expiryMonth: 'adyenjs_month',
        expiryYear: 'adyenjs_year',
        cvv: 'adyenjs_cvv',
      })
    );
    native.validateCardNumber.mockResolvedValue(true);
    native.validateCardExpiryDate.mockResolvedValue(true);
    native.validateCardSecurityCode.mockResolvedValue(true);
  });

  test('encrypts every card field and validates number, expiry and security code concurrently', async () => {
    const [encrypted, number, expiry, securityCode] = await Promise.all([
      AdyenCSE.encryptCard(testCard, 'test_public_key'),
      AdyenCSE.validateCardNumber(testCard.number, true),
      AdyenCSE.validateCardExpiryDate('03', '30'),
      AdyenCSE.validateCardSecurityCode('737', 'visa'),
    ]);

    expect(encrypted).toEqual({
      number: 'adyenjs_number',
      expiryMonth: 'adyenjs_month',
      expiryYear: 'adyenjs_year',
      cvv: 'adyenjs_cvv',
    });
    expect([number, expiry, securityCode]).toEqual([true, true, true]);
    expect(native.encryptCard).toHaveBeenCalledWith(
      JSON.stringify(testCard),
      'test_public_key'
    );
    expect(native.validateCardNumber).toHaveBeenCalledWith(
      '4111111111111111',
      true
    );
    expect(native.validateCardExpiryDate).toHaveBeenCalledWith('03', '30');
    expect(native.validateCardSecurityCode).toHaveBeenCalledWith('737', 'visa');
  });

  test('reports a failed validation without failing the other checks', async () => {
    native.validateCardNumber.mockResolvedValueOnce(false);

    const results = await Promise.all([
      AdyenCSE.validateCardNumber('4111111111111112', true),
      AdyenCSE.validateCardExpiryDate('03', '30'),
      AdyenCSE.validateCardSecurityCode('737', 'visa'),
    ]);

    expect(results).toEqual([false, true, true]);
  });

  test('propagates a native encryption rejection to the caller', async () => {
    native.encryptCard.mockRejectedValueOnce(new Error('Invalid public key'));

    await expect(AdyenCSE.encryptCard(testCard, 'bad_key')).rejects.toThrow(
      'Invalid public key'
    );
  });
});
