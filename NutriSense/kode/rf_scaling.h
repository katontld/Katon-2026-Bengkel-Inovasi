#ifndef RF_SCALING_H
#define RF_SCALING_H

// StandardScaler: fitur terpilih urut = [nir_s, nir_t, nir_u, nir_v, nir_w, temperature]
// Gunakan: x_scaled[i] = (x_raw[i] - mean[i]) / std[i]

static const int RF_N_FEATURES = 6;

static const double RF_MEAN[6] = {807.0422222, 1108.213333, 690.2, 476.6333333, 261.2711111, 24.81};
static const double RF_STD[6] = {220.4638647, 337.2935352, 221.1190328, 129.6462749, 79.70585449, 4.035109434};

#endif
