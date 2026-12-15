// One frame in host memory, one byte mask per pixel back in host memory.
// Build with nvcc -O3 -arch=native -Xcompiler=-mcpu=native -std=c++17 gb10.cu -o depth
#include <cuda_runtime.h>
#include <algorithm>
#include <array>
#include <cassert>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <sched.h>
#include <vector>

#define CUDA(call) do { auto err = (call); if (err != cudaSuccess) { \
  fprintf(stderr, "%s failed: %s\n", #call, cudaGetErrorString(err)); exit(2); } } while (0)

using Sample = uint16_t;
using Mask = uint8_t;

__global__ void kernel(const Sample* depth, Mask* output, int n) {
  int i = blockIdx.x * blockDim.x + threadIdx.x;
  if (i < n) output[i] = depth[i] >= 400 && depth[i] <= 1800;
}

static void cpu(const Sample* __restrict__ depth, Mask* __restrict__ output, int n) {
  for (int i = 0; i < n; ++i) output[i] = unsigned(depth[i] - 400) <= 1400;
}

static void pin(int core) {
  cpu_set_t set;
  CPU_ZERO(&set);
  CPU_SET(core, &set);
  if (sched_setaffinity(0, sizeof(set), &set)) { perror("sched_setaffinity"); exit(3); }
}

int main(int argc, char** argv) {
  if (argc != 3) {
    fprintf(stderr, "Usage: depth <Cortex-A725 cpu id> <Cortex-X925 cpu id>\n");
    return 1;
  }
  int small = atoi(argv[1]), big = atoi(argv[2]);
  if (small < 0 || big < 0 || small >= CPU_SETSIZE || big >= CPU_SETSIZE || small == big) return 1;
  pin(big);
  cudaDeviceProp device{};
  CUDA(cudaGetDeviceProperties(&device, 0));
  fprintf(stderr, "%s, SM %d.%d. CPU ids %d %d\n", device.name, device.major, device.minor, small, big);
  if (!device.canMapHostMemory) return 1;
  constexpr int capacity = 1920 * 1080;
  Sample *input, *mappedIn, *deviceIn;
  Mask *out, *mappedOut, *deviceOut;
  CUDA(cudaHostAlloc(&input, capacity * sizeof(Sample), cudaHostAllocMapped));
  CUDA(cudaHostAlloc(&out, capacity, cudaHostAllocMapped));
  CUDA(cudaHostGetDevicePointer(&mappedIn, input, 0));
  CUDA(cudaHostGetDevicePointer(&mappedOut, out, 0));
  CUDA(cudaMalloc(&deviceIn, capacity * sizeof(Sample)));
  CUDA(cudaMalloc(&deviceOut, capacity));
  std::vector<Mask> expected(capacity);
  std::mt19937 random(1701);
  const int shapes[][2] = {{64,48},{128,96},{160,120},{224,224},{320,240},{424,240},
                           {640,480},{848,480},{1024,768},{1280,720},{1920,1080}};
  puts("round,width,height,a725,x925,mapped,copy");
  for (int round = -6; round < 64; ++round) {
    std::array<int,11> order{};
    for (int i = 0; i < 11; i++) order[i] = i;
    std::shuffle(order.begin(), order.end(), random);
    for (int shape : order) {
      pin(big);
      int width = shapes[shape][0], height = shapes[shape][1], n = width * height;
      for (int i = 0; i < n; i++) input[i] = random() % 4096;
      const Sample edge[] = {0,399,400,401,1799,1800,1801,65535};
      std::copy(std::begin(edge), std::end(edge), input);
      for (int i = 0; i < n; i++) expected[i] = input[i] < 400 || input[i] > 1800 ? 0 : 1;
      std::array<int,4> paths{0,1,2,3};
      std::shuffle(paths.begin(), paths.end(), random);
      long long ns[4];
      for (int path : paths) {
        pin(path == 0 ? small : big);
        std::fill_n(out, n, Mask(2)); // A missing output write must fail the check.
        auto start = std::chrono::steady_clock::now();
        if (path < 2) {
          cpu(input, out, n);
        } else if (path == 2) {
          kernel<<<(n + 255) / 256, 256>>>(mappedIn, mappedOut, n);
          CUDA(cudaGetLastError());
          CUDA(cudaDeviceSynchronize());
        } else {
          CUDA(cudaMemcpy(deviceIn, input, n * sizeof(Sample), cudaMemcpyHostToDevice));
          kernel<<<(n + 255) / 256, 256>>>(deviceIn, deviceOut, n);
          CUDA(cudaGetLastError());
          CUDA(cudaMemcpy(out, deviceOut, n, cudaMemcpyDeviceToHost));
          CUDA(cudaDeviceSynchronize());
        }
        ns[path] = std::chrono::duration_cast<std::chrono::nanoseconds>(
          std::chrono::steady_clock::now() - start).count();
        if (!std::equal(out, out + n, expected.begin())) {
          fprintf(stderr, "Mismatch at round %d, %dx%d, path %d\n",round,width,height,path);
          return 4;
        }
      }
      if (round >= 0) printf("%d,%d,%d,%lld,%lld,%lld,%lld\n",
        round,width,height,ns[0],ns[1],ns[2],ns[3]);
    }
  }
  CUDA(cudaFree(deviceOut));
  CUDA(cudaFree(deviceIn));
  CUDA(cudaFreeHost(out));
  CUDA(cudaFreeHost(input));
  fprintf(stderr, "All pixel comparisons passed\n");
}
